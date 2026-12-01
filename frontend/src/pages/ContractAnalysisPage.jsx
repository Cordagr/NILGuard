import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Document, Page, pdfjs } from 'react-pdf';
import { ToastMessage } from '../components/ui/toast';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';
import '../styles/pages/ContractAnalysis.css';
import '../styles/pages/StudentDashboard.css';
import { getContractAnalysis, getContractFileUrl } from '../services/contractApi';
import { getComplianceRequestFileUrl } from '../services/complianceApi';

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

function formatDateTime(value) {
  if (!value) {
    return 'Not available';
  }

  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(value));
}

function formatElapsedTime(totalSeconds) {
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');

  return `${minutes}:${seconds}`;
}

function getAiStatusLabel(status) {
  const labels = {
    completed: 'AI review complete',
    failed: 'AI review failed',
    unavailable: 'AI review unavailable',
    unreadable: 'PDF text unavailable',
    not_a_contract: 'Document not identified as a contract'
  };

  return labels[status] || 'AI review status';
}

function getSeverityLabel(severity) {
  if (severity === 'high') {
    return 'High';
  }

  if (severity === 'medium') {
    return 'Medium';
  }

  if (severity === 'low') {
    return 'Low';
  }

  return 'Info';
}

function formatFindingCategory(category) {
  return String(category || '')
    .replace(/_/g, ' ')
    .replace(/\bncaa\b/gi, 'NCAA');
}

function escapeRegExp(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getHighlightTokens(finding) {
  const findingTokens = [
    ...(finding?.matchedTerms || []),
    ...((finding?.references || []).flatMap((reference) => reference.highlightedText || []))
  ]
    .map((token) => String(token || '').trim())
    .filter(Boolean);

  return [...new Set(findingTokens)].sort((left, right) => right.length - left.length);
}

function renderPdfHighlightedText(text, tokens) {
  const content = String(text || '');

  if (!content || !tokens.length) {
    return escapeHtml(content);
  }

  const phrasePatterns = tokens.map((phrase) =>
    phrase
      .split(/\s+/)
      .map(escapeRegExp)
      .join('\\W+')
  );
  const phrasePattern = `\\b(?:${phrasePatterns.join('|')})\\b`;
  const matcher = new RegExp(`(${phrasePattern})`, 'gi');
  const exactPhraseMatcher = new RegExp(`^${phrasePattern}$`, 'i');
  const parts = content.split(matcher).filter(Boolean);

  return parts.map((part) => {
    if (exactPhraseMatcher.test(part)) {
      return `<mark class="analysis-pdf-highlight">${escapeHtml(part)}</mark>`;
    }

    return escapeHtml(part);
  }).join('');
}

function getEvidenceQuote(finding) {
  const referenceQuote = finding?.references
    ?.flatMap((reference) => reference.highlightedText || [])
    .find(Boolean);

  return String(finding?.evidence?.quote || referenceQuote || '').trim();
}

function getPdfHighlightTokens(finding) {
  const quote = getEvidenceQuote(finding);
  const words = quote.match(/[A-Za-z0-9]+/g) || [];

  if (words.length < 4) {
    return [];
  }

  const phrases = [];
  for (let index = 0; index < words.length; index += 4) {
    phrases.push(words.slice(index, index + 4));
  }

  if (phrases.length > 1 && phrases[phrases.length - 1].length < 3) {
    phrases[phrases.length - 2].push(...phrases.pop());
  }

  return phrases
    .slice(0, 12)
    .map((phrase) => phrase.join(' '));
}

function ContractAnalysisPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user: currentUser } = useAuth();
  const currentUserId = currentUser?.id;
  const contractId = searchParams.get('contractId') || '';
  const fileName = searchParams.get('fileName') || 'Selected Contract';
  const mode = searchParams.get('mode') || 'analyze';
  const requestId = searchParams.get('requestId') || '';
  const [analysis, setAnalysis] = useState(null);
  const [contract, setContract] = useState(null);
  const [review, setReview] = useState(null);
  const [reportError, setReportError] = useState('');
  const [findings, setFindings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [aiStatus, setAiStatus] = useState('loading');
  const [aiMessage, setAiMessage] = useState('');
  const [aiAnalysis, setAiAnalysis] = useState(null);
  const [aiCacheHit, setAiCacheHit] = useState(false);
  const [isRefreshingAi, setIsRefreshingAi] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [requestStartedAt, setRequestStartedAt] = useState(null);
  const [selectedFindingId, setSelectedFindingId] = useState('');
  const [selectedAiFindingId, setSelectedAiFindingId] = useState('');
  const [pdfPageCount, setPdfPageCount] = useState(0);
  const [pdfLoadError, setPdfLoadError] = useState('');
  const [pdfZoom, setPdfZoom] = useState(1);
  const [pdfContainerWidth, setPdfContainerWidth] = useState(540);
  const loadSequenceRef = useRef(0);
  const pdfContainerRef = useRef(null);

  const loadAnalysis = useCallback(async ({ refresh = false } = {}) => {
    if (!currentUserId) {
      navigate('/login');
      return;
    }

    if (!contractId) {
      setErrorMessage('A contract id is required to open the analysis report.');
      setIsLoading(false);
      return;
    }

    const loadSequence = loadSequenceRef.current + 1;
    loadSequenceRef.current = loadSequence;
    const startedAt = Date.now();

    if (refresh) {
      setIsRefreshingAi(true);
    } else {
      setIsLoading(true);
      setErrorMessage('');
      setAiStatus('loading');
    }

    setElapsedSeconds(0);
    setRequestStartedAt(startedAt);

    try {
      const response = await getContractAnalysis(
        { id: currentUserId },
        contractId,
        { refresh, requestId }
      );

      if (loadSequenceRef.current !== loadSequence) {
        return;
      }

      const nextAnalysis = response.analysis || null;
      const responseFindings = Array.isArray(response.findings) ? response.findings : [];
      const analysisFindings = Array.isArray(nextAnalysis?.findings) ? nextAnalysis.findings : [];
      const resolvedFindings = responseFindings.length > 0 ? responseFindings : analysisFindings;
      const nextAiAnalysis = response.aiAnalysis || null;
      const nextAiFindings = Array.isArray(nextAiAnalysis?.findings) ? nextAiAnalysis.findings : [];

      setAnalysis(nextAnalysis);
      setContract(response.contract || null);
      setReview(response.review || null);
      setFindings(resolvedFindings);
      setAiStatus(response.aiStatus || 'unavailable');
      setAiMessage(response.aiMessage || '');
      setAiAnalysis(nextAiAnalysis);
      setAiCacheHit(Boolean(response.aiCacheHit));

      if (resolvedFindings.length > 0) {
        setSelectedFindingId((currentId) =>
          resolvedFindings.some((finding) => finding.id === currentId)
            ? currentId
            : resolvedFindings[0].id
        );
      }

      if (nextAiFindings.length > 0) {
        setSelectedAiFindingId((currentId) =>
          nextAiFindings.some((finding) => finding.id === currentId)
            ? currentId
            : nextAiFindings[0].id
        );
      } else {
        setSelectedAiFindingId('');
      }
    } catch (error) {
      if (loadSequenceRef.current !== loadSequence) {
        return;
      }

      const message = error.message || 'Unable to load the contract analysis.';
      console.error('[NILGuard] Contract analysis request failed', {
        stage: refresh ? 'fresh-review' : 'initial-load',
        message
      });

      if (refresh) {
        setAiStatus('failed');
        setAiMessage(message);
      } else {
        setErrorMessage(message);
        setAiStatus('failed');
        setAiMessage(message);
      }
    } finally {
      if (loadSequenceRef.current === loadSequence) {
        setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
        setRequestStartedAt(null);
        if (refresh) {
          setIsRefreshingAi(false);
        } else {
          setIsLoading(false);
        }
      }
    }
  }, [contractId, currentUserId, navigate, requestId]);

  useEffect(() => {
    if (!currentUserId) {
      navigate('/login');
      return undefined;
    }

    if (!contractId) {
      setErrorMessage('A contract id is required to open the analysis report.');
      setIsLoading(false);
      return undefined;
    }

    loadAnalysis();

    return () => {
      loadSequenceRef.current += 1;
    };
  }, [contractId, currentUserId, loadAnalysis, navigate]);

  useEffect(() => {
    if (!requestStartedAt) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - requestStartedAt) / 1000));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [requestStartedAt]);

  useEffect(() => {
    const container = pdfContainerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') {
      return undefined;
    }

    const observer = new ResizeObserver((entries) => {
      const nextWidth = Math.floor(entries[0]?.contentRect?.width || 540);
      setPdfContainerWidth(Math.max(280, nextWidth - 16));
    });

    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const selectedFinding = useMemo(() => {
    // Keep the current finding visible.
    if (!findings.length) {
      return null;
    }

    return findings.find((finding) => finding.id === selectedFindingId) || findings[0];
  }, [findings, selectedFindingId]);

  const aiFindings = Array.isArray(aiAnalysis?.findings) ? aiAnalysis.findings : [];
  const selectedAiFinding = useMemo(() => {
    if (!aiFindings.length) {
      return null;
    }

    return aiFindings.find((finding) => finding.id === selectedAiFindingId) || aiFindings[0];
  }, [aiFindings, selectedAiFindingId]);
  const aiEvidenceQuote = getEvidenceQuote(selectedAiFinding);
  const pdfHighlightTokens = useMemo(
    () => getPdfHighlightTokens(selectedAiFinding),
    [selectedAiFinding]
  );
  const isAiBusy = isLoading || isRefreshingAi;
  const canRetryAi = ['failed', 'unavailable'].includes(aiStatus) || Boolean(errorMessage);

  const summary = analysis?.summary || {};

  // Keep counts in sync.
  const flaggedCount = findings.filter((f) => f.status === 'flagged').length;
  const passedCount  = findings.filter((f) => f.status === 'pass').length;

  const metrics = {
    riskScore:            summary.riskScore            ?? analysis?.score ?? 0,
    flaggedFindingCount:  summary.flaggedFindingCount  ?? flaggedCount,
    passedCheckpointCount: summary.passedCheckpointCount ?? passedCount,
    topSeverity:          summary.topSeverity          ?? (typeof analysis?.isContract === 'boolean' ? (analysis.isContract ? 'low' : 'high') : 'low'),
    contractScreeningPassed: typeof summary.contractScreeningPassed === 'boolean' ? summary.contractScreeningPassed : analysis?.isContract,
    generatedAt: summary.generatedAt ?? analysis?.generatedAt,
    school:      summary.school,
    division:    summary.division,
    stateName:   summary.stateName
  };

  const highlightTokens = useMemo(() => getHighlightTokens(selectedFinding), [selectedFinding]);
  const effectiveRequestId = requestId || review?.requestId || '';
  const contractFileUrl = currentUserId && contractId
    ? currentUser?.role === 'compliance'
      ? effectiveRequestId
        ? getComplianceRequestFileUrl({ id: currentUserId }, effectiveRequestId)
        : ''
      : getContractFileUrl({ id: currentUserId }, contractId)
    : '';
  const pdfDevicePixelRatio = typeof window !== 'undefined' ? Math.max(window.devicePixelRatio || 1, 2) : 2;
  const pdfPageWidth = Math.round(Math.min(pdfContainerWidth, 760) * pdfZoom);
  const pdfFile = useMemo(() => {
    if (!contractFileUrl || !currentUserId) {
      return null;
    }

    return {
      url: contractFileUrl,
      withCredentials: true
    };
  }, [contractFileUrl, currentUserId]);

  useEffect(() => {
    setPdfPageCount(0);
    setPdfLoadError('');
  }, [contractFileUrl]);

  const PANEL_PADDING = '1.2rem';
  const TITLE_STYLE = { margin: 0, marginBottom: 10, fontSize: 22 };
  const displayedStatus = isAiBusy ? 'Review in progress' : getAiStatusLabel(aiStatus);
  const displayedStatusClass = isAiBusy
    ? 'loading'
    : ['completed'].includes(aiStatus)
      ? 'complete'
      : ['failed', 'unavailable'].includes(aiStatus) || errorMessage
        ? 'error'
        : 'notice';
  const aiSeverityCounts = aiFindings.reduce((counts, finding) => {
    counts[finding.severity] = (counts[finding.severity] || 0) + 1;
    return counts;
  }, {});

  const handleDownloadReport = async () => {
    setReportError('');
    let jsPDF;
    try {
      ({ jsPDF } = await import('jspdf'));
    } catch (error) {
      console.error('[NILGuard] Could not load the PDF report generator', error);
      setReportError('The PDF report could not be prepared. Please try again.');
      return;
    }

    const pdf = new jsPDF();
    const margin = 18;
    const contentWidth = 174;
    const lineHeight = 5;
    let y = 20;

    const reportText = (value) => String(value ?? 'Not provided')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'")
      .replace(/[–—]/g, '-')
      .replace(/[^\x20-\x7E]/g, ' ');

    const addText = (value, { fontSize = 10, bold = false, indent = 0, after = 3 } = {}) => {
      pdf.setFont('helvetica', bold ? 'bold' : 'normal');
      pdf.setFontSize(fontSize);
      const lines = pdf.splitTextToSize(reportText(value), contentWidth - indent);
      lines.forEach((line) => {
        if (y + lineHeight > 280) {
          pdf.addPage();
          y = 20;
        }
        pdf.text(line, margin + indent, y);
        y += lineHeight;
      });
      y += after;
    };

    const addSection = (title) => {
      y += 2;
      addText(title, { fontSize: 13, bold: true, after: 2 });
    };

    const conditions = review?.guidelines || [];
    const reportStudentName = review?.studentName ||
      analysis?.agreementMetadata?.athleteName ||
      (currentUser?.role === 'student'
        ? [currentUser.firstName, currentUser.lastName].filter(Boolean).join(' ') || currentUser.name
        : '');
    const reportSchool =
      analysis?.agreementMetadata?.school ||
      contract?.school ||
      review?.studentSchool ||
      metrics.school ||
      currentUser?.school ||
      'Not provided';
    const contractAthleteEmail = analysis?.agreementMetadata?.athleteEmail || '';
    const reportDivision =
      contract?.ncaaDivision || metrics.division || review?.studentDivision || 'Not provided';
    const aiSeveritySummary =
      `High ${aiSeverityCounts.high || 0}, Medium ${aiSeverityCounts.medium || 0}, Low ${aiSeverityCounts.low || 0}`;
    const nextSteps = !review
      ? 'This contract has not been submitted for compliance review. Submit it to a compliance officer to receive a formal decision.'
      : review.status === 'pending'
        ? 'Compliance review is pending. Follow up with the assigned compliance officer for a final decision and complete any conditions marked as needing changes by their deadlines.'
      : review.status === 'accepted'
        ? 'The contract was accepted. Complete any listed conditions by their deadlines and keep the approval with the agreement.'
        : 'The contract was rejected. Review the rejection reason and condition feedback, make the requested changes, and resubmit for review.';

    addText('NILGuard Contract Analysis Report', { fontSize: 18, bold: true, after: 1 });
    addText(`Report generated: ${formatDateTime(new Date())}`);
    addText(`Contract: ${contract?.fileName || fileName}`, { bold: true });
    addText(`Contract ID: ${contractId}`);
    addText(`Student: ${reportStudentName || 'Name not provided'}`);
    if (contractAthleteEmail) addText(`Athlete email in contract: ${contractAthleteEmail}`);
    if (review?.studentEmail && review.studentEmail !== contractAthleteEmail) {
      addText(`Student account email: ${review.studentEmail}`);
    }
    addText(`School: ${reportSchool}`);
    addText(`Division: ${reportDivision}`);

    addSection('Executive Summary');
    addText(aiAnalysis?.executiveSummary || analysis?.summary?.executiveSummary || 'No executive summary is available.');
    addText(`AI review status: ${getAiStatusLabel(aiStatus)}`);
    addText(`Overall AI risk: ${aiAnalysis?.overallRisk ? getSeverityLabel(aiAnalysis.overallRisk) : 'Not available'}`);
    addText(`AI finding severity counts: ${aiSeveritySummary}`);
    addText(`Rule-based screening: ${metrics.contractScreeningPassed === false ? 'Document not identified as a contract' : `${metrics.flaggedFindingCount} flagged, ${metrics.passedCheckpointCount} passed`}`);

    addSection('AI Findings');
    if (!aiFindings.length) {
      addText('No AI findings are available.');
    } else {
      aiFindings.forEach((finding, index) => {
        addText(`${index + 1}. ${finding.title || 'Untitled finding'} (${getSeverityLabel(finding.severity)} risk)`, { bold: true });
        if (finding.summary) addText(finding.summary, { indent: 4 });
        const quote = getEvidenceQuote(finding);
        if (quote) addText(`Supporting contract excerpt: "${quote}"`, { indent: 4 });
        if (finding.recommendation) addText(`Suggested next step: ${finding.recommendation}`, { indent: 4 });
      });
    }

    addSection('Rule-Based Findings');
    addText('These checks confirm whether selected topics appear in the contract text. A pass is not an AI risk rating or a compliance decision.');
    if (!findings.length) {
      addText('No rule-based findings are available.');
    } else {
      findings.forEach((finding, index) => {
        const status = finding.status === 'pass'
          ? 'Pass'
          : `${getSeverityLabel(finding.severity)} risk; Flagged`;
        addText(`${index + 1}. ${finding.title || 'Untitled finding'} - ${status}`, { bold: true });
        if (finding.summary) addText(finding.summary, { indent: 4 });
        (finding.references || []).forEach((reference) => {
          if (reference.label) addText(reference.label, { bold: true, indent: 4 });
          if (reference.excerpt) addText(`Supporting excerpt: "${reference.excerpt}"`, { indent: 4 });
        });
      });
    }

    addSection('Compliance Review');
    addText(`Review status: ${review?.status || 'Not submitted for compliance review'}`, { bold: true });
    if (review?.assignedComplianceEmail) addText(`Assigned reviewer: ${review.assignedComplianceEmail}`);
    if (review?.submittedAt) addText(`Submitted: ${formatDateTime(review.submittedAt)}`);
    if (review?.reviewDueAt) addText(`Review due: ${formatDateTime(review.reviewDueAt)}`);
    if (review?.reviewedAt) addText(`Decision date: ${formatDateTime(review.reviewedAt)}`);
    if (review?.reviewerEmail) addText(`Reviewed by: ${review.reviewerEmail}`);
    if (review?.rejectionReason) addText(`Rejection reason: ${review.rejectionReason}`);
    if (conditions.length) {
      addText('Conditions and review status:', { bold: true });
      conditions.forEach((condition, index) => {
        addText(`${index + 1}. ${condition.title || 'Untitled condition'} - ${String(condition.decision || 'pending').replace(/_/g, ' ')}`, { indent: 4 });
        if (condition.summary) addText(condition.summary, { indent: 8 });
        if (condition.dueAt) addText(`Deadline: ${formatDateTime(condition.dueAt)}`, { indent: 8 });
        if (condition.feedback) addText(`Officer feedback: ${condition.feedback}`, { indent: 8 });
      });
    } else {
      addText('No review conditions are recorded.');
    }
    (review?.reviewHistory || []).forEach((entry) => {
      addText(`Prior decision: ${entry.outcome || 'Not available'}${entry.reviewedAt ? ` on ${formatDateTime(entry.reviewedAt)}` : ''}${entry.reviewerEmail ? ` by ${entry.reviewerEmail}` : ''}`);
      if (entry.rejectionReason) addText(`Prior rejection reason: ${entry.rejectionReason}`, { indent: 4 });
    });

    addSection('Next Steps');
    addText(nextSteps);
    if (review?.status === 'pending' && conditions.some((condition) => condition.decision === 'needs_changes')) {
      addText('At least one condition is marked as needing changes. Review its feedback and deadline with the compliance officer.');
    }
    addText('Informational screening only; not legal advice or a final compliance decision.');

    const pageCount = pdf.internal.getNumberOfPages();
    for (let page = 1; page <= pageCount; page += 1) {
      pdf.setPage(page);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.text(`NILGuard | Page ${page} of ${pageCount}`, margin, 289);
    }
    const safeName = reportText(contract?.fileName || fileName)
      .replace(/\.pdf$/i, '')
      .replace(/[^A-Za-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'contract';
    pdf.save(`${safeName}-analysis-report.pdf`);
  };

  const backToDashboard = currentUser?.role === 'compliance'
    ? '/dashboard/compliance'
    : currentUser?.role === 'student'
      ? '/dashboard/student'
      : '/contracts';
  const backLinkLabel = currentUser?.role === 'compliance'
    ? 'Back to Compliance Dashboard'
    : currentUser?.role === 'student'
      ? 'Back to Student Dashboard'
      : 'Back to Contracts';

  return (
    <div className="analysis-container" style={{ padding: '0.5em 0.2em', minHeight: '100vh' }}>
      <header className="analysis-header">
        <h1>Contract Analysis Report</h1>
        <Link
          to={backToDashboard}
          className="analysis-exit-link analysis-header-exit-link"
          style={{ position: 'fixed', top: '12px', right: '16px', left: 'auto', zIndex: 1000 }}
        >
          {backLinkLabel}
        </Link>
      </header>

      {reportError && (
        <div className="analysis-report-error">
          <ToastMessage message={reportError} variant="error" title="Report download failed" />
        </div>
      )}

      {review && (
        <section className="analysis-review-status" aria-label="Compliance review status">
          <div>
            <span className="analysis-ai-eyebrow">Compliance review</span>
            <h2>{review.status || 'Review status unavailable'}</h2>
          </div>
          <div>
            <strong>Assigned reviewer</strong>
            <span>{review.assignedComplianceEmail || 'Not assigned'}</span>
          </div>
          <div>
            <strong>Conditions</strong>
            <span>{review.guidelines?.length || 0}</span>
          </div>
          {review.rejectionReason && (
            <p><strong>Rejection reason:</strong> {review.rejectionReason}</p>
          )}
        </section>
      )}

      <main className="analysis-grid analysis-report-grid">
        <section className="analysis-results analysis-results-column">
          <div className="analysis-panel" style={{ padding: PANEL_PADDING, borderRadius: 8 }}>
            <section className="analysis-ai-section" aria-labelledby="ai-review-heading">
              <div className="analysis-ai-heading">
                <div>
                  <span className="analysis-ai-eyebrow">AI-assisted contract review</span>
                  <h2 id="ai-review-heading">AI Contract Review</h2>
                </div>
                <span className={`analysis-ai-status ${displayedStatusClass}`} aria-live="polite">
                  {displayedStatus}
                </span>
              </div>

              {isAiBusy ? (
                <div className="analysis-ai-loading" role="status" aria-live="polite">
                  <span className="analysis-loading-spinner" aria-hidden="true" />
                  <div>
                    <h3>{isRefreshingAi ? 'Running a fresh AI review' : 'Reviewing this agreement'}</h3>
                    <p>The PDF stays open while NILGuard prepares the review.</p>
                    <span className="analysis-elapsed-time">Elapsed: {formatElapsedTime(elapsedSeconds)}</span>
                  </div>
                </div>
              ) : errorMessage ? (
                <ToastMessage
                  message={errorMessage}
                  variant="error"
                  title="Analysis could not be loaded"
                  actionLabel="Retry analysis"
                  onAction={() => loadAnalysis({ refresh: true })}
                />
              ) : aiAnalysis ? (
                <>
                  {aiStatus !== 'completed' && aiMessage && (
                    <ToastMessage
                      message={aiMessage}
                      variant="error"
                      title="The latest AI review did not finish"
                      detail={`${aiMessage}${aiAnalysis ? ' Previous saved review is still shown below.' : ''}`}
                    />
                  )}

                  <div className="analysis-ai-summary">
                    <div className="analysis-ai-summary-heading">
                      <h3>Executive Summary</h3>
                      <span className={`risk-badge ${aiAnalysis.overallRisk || 'info'}`}>
                        Overall risk: {getSeverityLabel(aiAnalysis.overallRisk)}
                      </span>
                    </div>
                    <p>{aiAnalysis.executiveSummary || 'No summary was returned for this review.'}</p>
                    <div className="analysis-ai-meta">
                      {aiAnalysis.model && <span>Model: {aiAnalysis.model}</span>}
                      {aiAnalysis.generatedAt && <span>Reviewed: {formatDateTime(aiAnalysis.generatedAt)}</span>}
                      {aiCacheHit && <span>Using saved analysis</span>}
                    </div>
                  </div>

                  <div className="analysis-ai-counts" aria-label="AI finding counts">
                    <div><strong>{aiFindings.length}</strong><span>Findings</span></div>
                    <div><strong>{aiSeverityCounts.high || 0}</strong><span>High</span></div>
                    <div><strong>{aiSeverityCounts.medium || 0}</strong><span>Medium</span></div>
                    <div><strong>{aiSeverityCounts.low || 0}</strong><span>Low</span></div>
                  </div>

                  <div className="analysis-ai-findings-heading">
                    <h3>AI Findings</h3>
                  </div>

                  {aiFindings.length === 0 ? (
                    <div className="analysis-ai-empty">
                      No findings were returned. Review the applicable rules and full agreement before making a decision.
                    </div>
                  ) : (
                    <div className="analysis-ai-findings-list">
                      {aiFindings.map((finding) => {
                        const quote = getEvidenceQuote(finding);
                        const isSelected = finding.id === selectedAiFinding?.id;

                        return (
                          <button
                            type="button"
                            key={finding.id}
                            className={`analysis-ai-finding ${finding.severity || 'medium'}${isSelected ? ' selected' : ''}`}
                            onClick={() => setSelectedAiFindingId(finding.id)}
                            aria-pressed={isSelected}
                          >
                            <span className="analysis-ai-finding-badges">
                              <span className={`risk-badge ${finding.severity || 'medium'}`}>
                                {getSeverityLabel(finding.severity)} risk
                              </span>
                              {finding.category && <span className="analysis-ai-category">{formatFindingCategory(finding.category)}</span>}
                              {finding.rubricId && <span className="analysis-ai-rubric">{finding.rubricId}</span>}
                            </span>
                            <strong className="analysis-ai-finding-title">{finding.title}</strong>
                            {finding.summary && <span className="analysis-ai-finding-summary">{finding.summary}</span>}
                            {quote && (
                              <span className="analysis-ai-evidence">
                                <b>Evidence from the agreement</b>
                                <span>“{quote}”</span>
                              </span>
                            )}
                            {finding.recommendation && (
                              <span className="analysis-ai-recommendation">
                                <b>Suggested review:</b> {finding.recommendation}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="analysis-ai-actions">
                    <button
                      type="button"
                      className="analysis-ai-run-button"
                      onClick={() => loadAnalysis({ refresh: true })}
                      disabled={isAiBusy}
                    >
                      Run fresh AI review
                    </button>
                  </div>
                </>
              ) : (
                <ToastMessage
                  message={aiMessage || 'The AI review is not available for this agreement.'}
                  variant={canRetryAi ? 'error' : 'info'}
                  title={getAiStatusLabel(aiStatus)}
                  actionLabel={canRetryAi ? 'Retry AI review' : undefined}
                  onAction={() => loadAnalysis({ refresh: true })}
                />
              )}

              <p className="analysis-ai-disclaimer">
                Informational review only. This is not legal advice or a final compliance decision. A compliance officer must review the agreement and make the final determination.
              </p>
            </section>

          </div>
        </section>

        <section className="analysis-pdf-viewer">
          <div className="analysis-pdf-heading">
            <div>
              <h2 style={TITLE_STYLE}>Contract PDF</h2>
              <p>{contract?.fileName || fileName}</p>
            </div>
            <div className="compact-toolbar">
              <button
                className="analysis-pdf-zoom-button small"
                onClick={() => setPdfZoom((zoom) => Math.max(0.5, zoom - 0.1))}
                title="Zoom out"
                aria-label="Zoom out"
              >−</button>
              <span className="analysis-pdf-zoom-label small">{Math.round(pdfZoom * 100)}%</span>
              <button
                className="analysis-pdf-zoom-button small"
                onClick={() => setPdfZoom((zoom) => Math.min(2, zoom + 0.1))}
                title="Zoom in"
                aria-label="Zoom in"
              >+</button>
              <button className="analysis-pdf-reset-button small" onClick={() => setPdfZoom(1)}>Reset</button>
              <button
                type="button"
                className="analysis-report-download-button"
                onClick={handleDownloadReport}
                disabled={isLoading || Boolean(errorMessage) || !contract}
              >
                Download PDF report
              </button>
            </div>
          </div>

          {selectedAiFinding && aiEvidenceQuote && (
            <div className="analysis-pdf-evidence-note">
              <strong>Selected evidence</strong>
              <span>{aiEvidenceQuote}</span>
            </div>
          )}

          {pdfFile ? (
            <div className="analysis-pdf-content" ref={pdfContainerRef}>
              <Document
                file={pdfFile}
                onLoadSuccess={({ numPages }) => setPdfPageCount(numPages)}
                onLoadError={(error) => setPdfLoadError(error.message || 'Failed to load PDF')}
                loading={<div className="analysis-pdf-loading">Loading PDF…</div>}
              >
                {Array.from(new Array(pdfPageCount), (_page, index) => (
                  <Page
                    key={`page_${index + 1}`}
                    pageNumber={index + 1}
                    width={pdfPageWidth}
                    devicePixelRatio={pdfDevicePixelRatio}
                    renderAnnotationLayer
                    renderTextLayer
                    customTextRenderer={({ str }) => renderPdfHighlightedText(str, pdfHighlightTokens)}
                  />
                ))}
              </Document>
              {pdfLoadError ? (
                <ToastMessage message={pdfLoadError} variant="error" title="PDF preview unavailable" />
              ) : null}
            </div>
          ) : (
            <div className="analysis-pdf-loading">No contract PDF is available.</div>
          )}
        </section>
      </main>
    </div>
  );
}

export default ContractAnalysisPage;
