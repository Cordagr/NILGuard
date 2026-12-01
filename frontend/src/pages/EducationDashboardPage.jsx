
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

import logo from '../assets/NILGUARD.png';
import moneyIcon from '../assets/moneyModule.png';
import dealIcon from '../assets/dealModule.png';
import contractIcon from '../assets/contractModule.png';
import {
  educationCourses,
  getStudentEducationProgress,
  mergeEducationCourseProgress,
  readLocalEducationProgress,
  saveStudentEducationProgress,
  writeLocalEducationCourse
} from '../services/educationApi';
import '../styles/pages/EducationDashboardpage.css';

function EducationDashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [moneyBasicsProgress, setMoneyBasicsProgress] = useState({
    currentLesson: 0,
    completedLessons: []
  });
  const [moneyBasicsQuizResult, setMoneyBasicsQuizResult] = useState(null);
  const [nilDealsProgress, setNilDealsProgress] = useState(null);
  const [nilDealsQuizResult, setNilDealsQuizResult] = useState(null);
  const [contracts101Progress, setContracts101Progress] = useState(null);
  const [contracts101QuizResult, setContracts101QuizResult] = useState(null);

  const loadEducationData = async () => {
    if (!user?.id) {
      return;
    }

    const localProgress = readLocalEducationProgress(user.id);
    let serverProgress = {};

    try {
      const progressResponse = await getStudentEducationProgress();
      serverProgress = progressResponse.progress || {};
    } catch (error) {
      console.error('Unable to load education progress from the server; using locally saved progress:', error);
    }

    const savedProgress = {};
    for (const course of educationCourses) {
      const mergedProgress = mergeEducationCourseProgress(
        localProgress[course.id],
        serverProgress[course.id]
      );
      if (localProgress[course.id] || serverProgress[course.id]) {
        writeLocalEducationCourse(user.id, course.id, mergedProgress);
        savedProgress[course.id] = mergedProgress;
      }
    }

    setMoneyBasicsProgress(savedProgress.moneyBasics || { currentLesson: 0, completedLessons: [] });
    setMoneyBasicsQuizResult(savedProgress.moneyBasics?.quizResult || null);
    setNilDealsProgress(savedProgress.nilDeals || null);
    setNilDealsQuizResult(savedProgress.nilDeals?.quizResult || null);
    setContracts101Progress(savedProgress.contracts101 || null);
    setContracts101QuizResult(savedProgress.contracts101?.quizResult || null);
  };

  useEffect(() => {
    loadEducationData();
    window.addEventListener('focus', loadEducationData);

    return () => window.removeEventListener('focus', loadEducationData);
  }, [user?.id]);

  const resetCourse = (courseId) => {
    if (!user?.id) {
      return;
    }

    const resetProgress = { currentLesson: 0, completedLessons: [], quizResult: null };
    writeLocalEducationCourse(user.id, courseId, resetProgress);
    saveStudentEducationProgress(courseId, resetProgress).catch((error) => {
      console.error(`Unable to reset ${courseId} progress:`, error);
    });
  };

  const handleReviewMoneyBasics = () => {
    resetCourse('moneyBasics');
    setMoneyBasicsProgress({ currentLesson: 0, completedLessons: [] });
    setMoneyBasicsQuizResult(null);
    navigate('/student/education/money-basics');
  };

  const handleReviewNILDeals = () => {
    resetCourse('nilDeals');
    setNilDealsProgress(null);
    setNilDealsQuizResult(null);
    navigate('/student/education/nil-deals');
  };

  const handleReviewContracts101 = () => {
    resetCourse('contracts101');
    setContracts101Progress(null);
    setContracts101QuizResult(null);
    navigate('/student/education/contracts');
  };

  const completedCount = moneyBasicsProgress.completedLessons.length;
  const totalLessons = 3;
  const quizPassed =
  moneyBasicsQuizResult?.passed === true;

const moduleCompleted =
  completedCount === totalLessons && quizPassed;

  const hasStartedMoneyBasics =
  completedCount > 0 ||
  moneyBasicsProgress.currentLesson > 0 ||
  moneyBasicsQuizResult !== null;

const moneyBasicsButtonText = moduleCompleted
  ? 'Review Module →'
  : hasStartedMoneyBasics
    ? 'Resume Module →'
    : 'Start Module →';


const nilDealsCompletedLessons =
  nilDealsProgress?.completedLessons?.length ?? 0;

const nilDealsTotalLessons = 3;


const nilDealsHasStarted =
  nilDealsCompletedLessons > 0 ||
  nilDealsProgress?.currentLesson > 0 ||
  nilDealsQuizResult !== null;

const nilDealsQuizPassed =
  nilDealsQuizResult?.passed === true;

const nilDealsModuleCompleted =
  nilDealsCompletedLessons === nilDealsTotalLessons &&
  nilDealsQuizPassed;

const nilDealsButtonText = nilDealsModuleCompleted
  ? 'Review Module →'
  : nilDealsHasStarted
    ? 'Resume Module →'
    : 'Start Module →';

  
const contracts101CompletedLessons =
  contracts101Progress?.completedLessons?.length ?? 0;

const contracts101TotalLessons = 3;

const contracts101HasStarted =
  contracts101CompletedLessons > 0 ||
  contracts101Progress?.currentLesson > 0 ||
  contracts101QuizResult !== null;

const contracts101QuizPassed =
  contracts101QuizResult?.passed === true;

const contracts101ModuleCompleted =
  contracts101CompletedLessons === contracts101TotalLessons &&
  contracts101QuizPassed;

const contracts101ButtonText = contracts101ModuleCompleted
  ? 'Review Module →'
  : contracts101HasStarted
    ? 'Resume Module →'
    : 'Start Module →';

const completedModulesCount = [
  moduleCompleted,
  nilDealsModuleCompleted,
  contracts101ModuleCompleted
].filter(Boolean).length;

return (
    <div className="education-page">
      <header className="education-header">
        <div>
          <div className="learning-logo-wrap">
            <img src={logo} alt="NILGuard Logo" className="learning-logo" />
          </div>
          <p className="education-eyebrow">NILGUARD LEARNING CENTER</p>

          <h1>Education & Financial Literacy</h1>

          <p className="education-subtitle">
            Build the knowledge and confidence you need to manage your money,
            evaluate NIL opportunities, and understand your contracts.
          </p>
        </div>

        <button
          type="button"
          className="education-back-button"
          onClick={() => navigate('/dashboard/student')}
        >
          ← Back to Dashboard
        </button>
      </header>

      <main className="education-content">
        <section className="education-intro">
          <div className="education-overall-progress">
            <div className="education-overall-progress-heading">
              <span>Modules completed</span>
              <strong>{completedModulesCount} of 3</strong>
            </div>
            <div
              className="education-overall-progress-bar"
              role="progressbar"
              aria-label="Modules completed"
              aria-valuemin={0}
              aria-valuemax={3}
              aria-valuenow={completedModulesCount}
            >
              <span style={{ width: `${(completedModulesCount / 3) * 100}%` }} />
            </div>
          </div>
        </section>

        <section className="education-module-grid">

          {/* MODULE 1 */}
          <article className="education-module-card">
            <div className="education-module-card-top">
              <div className="education-module-icon">
                <img src={moneyIcon} alt="" />
              </div>
              {(moduleCompleted || !hasStartedMoneyBasics) && (
                <span className={`education-module-status ${moduleCompleted ? 'completed' : 'not-started'}`}>
                  {moduleCompleted ? 'Completed' : 'Not started'}
                </span>
              )}
            </div>

            <div className="education-module-content">
              <span className="education-module-label">MODULE 1</span>

              <h3>Money Basics & Habits</h3>
              <span className="education-course-meta">{totalLessons} lessons · Quiz</span>

              <p>
                Learn how to track your cash flow, understand your sources of
                income, and build a personal budget.
              </p>

              <ul>
                <li>Tracking cash flow</li>
                <li>Understanding sources of income</li>
                <li>Building a personal budget</li>
              </ul>

              {moneyBasicsQuizResult && (
  <div className="education-quiz-result">
    {quizPassed ? (
      <>
        <span className="education-quiz-status passed">
          ✓ Assessment Passed
        </span>

        <span className="education-quiz-score">
          {moneyBasicsQuizResult.percentage}%
        </span>
      </>
    ) : (
      <>
        <span className="education-quiz-status needs-review">
          Assessment Needs Review
        </span>

        <span className="education-quiz-score">
          {moneyBasicsQuizResult.score}/
                    {moneyBasicsQuizResult.totalQuestions}{' '}
          {moneyBasicsQuizResult.percentage}%
        </span>
      </>
    )}
  </div>
)}

              <div className="education-module-actions">
              <button
  type="button"
  className="education-module-button education-module-button-secondary"
  onClick={
    moduleCompleted
      ? handleReviewMoneyBasics
      : () => navigate('/student/education/money-basics')
  }
>
  {moneyBasicsButtonText}
</button>
              </div>
            </div>
          </article>

          {/* MODULE 2 */}
          <article className="education-module-card">
            <div className="education-module-card-top">
              <div className="education-module-icon">
                <img src={dealIcon} alt="" />
              </div>
              {(nilDealsModuleCompleted || !nilDealsHasStarted) && (
                <span className={`education-module-status ${nilDealsModuleCompleted ? 'completed' : 'not-started'}`}>
                  {nilDealsModuleCompleted ? 'Completed' : 'Not started'}
                </span>
              )}
            </div>

            <div className="education-module-content">
              <span className="education-module-label">MODULE 2</span>

              <h3>NIL Deal Basics & Partnerships</h3>
              <span className="education-course-meta">{nilDealsTotalLessons} lessons · Quiz</span>

              <p>
                Learn how to approach brands, evaluate NIL opportunities, and
                manage endorsement relationships.
              </p>

              <ul>
                <li>Brand outreach</li>
                <li>Evaluating NIL offers</li>
                <li>Managing endorsements</li>
              </ul>

              {nilDealsQuizResult && (
                <div className="education-quiz-result">
                  <span
                    className={`education-quiz-status ${
                      nilDealsQuizPassed ? 'passed' : 'needs-review'
                    }`}
                  >
                    {nilDealsQuizPassed
                      ? '✓ Assessment Passed'
                      : 'Assessment Needs Review'}
                  </span>

                  <span className="education-quiz-score">
                    {nilDealsQuizResult.score}/
                    {nilDealsQuizResult.totalQuestions}{' '}
                    ({nilDealsQuizResult.percentage}%)
                  </span>
                </div>
              )}

              <div className="education-module-actions">
              <button
  type="button"
  className="education-module-button education-module-button-secondary"
  onClick={
    nilDealsModuleCompleted
      ? handleReviewNILDeals
      : () => navigate('/student/education/nil-deals')
  }
>
  {nilDealsButtonText}
</button>
              </div>
            </div>
          </article>

          {/* MODULE 3 */}
          <article className="education-module-card">
            <div className="education-module-card-top">
              <div className="education-module-icon">
                <img src={contractIcon} alt="" />
              </div>
              {(contracts101ModuleCompleted || !contracts101HasStarted) && (
                <span className={`education-module-status ${contracts101ModuleCompleted ? 'completed' : 'not-started'}`}>
                  {contracts101ModuleCompleted ? 'Completed' : 'Not started'}
                </span>
              )}
            </div>

            <div className="education-module-content">
              <span className="education-module-label">MODULE 3</span>

              <h3>Contracts 101</h3>
              <span className="education-course-meta">{contracts101TotalLessons} lessons · Quiz</span>

              <p>
                Understand important contract terms, legal obligations, and
                when you should seek professional review.
              </p>

              <ul>
                <li>Identifying restrictive clauses</li>
                <li>Understanding legal obligations</li>
                <li>Knowing when to seek professional review</li>
              </ul>

              {contracts101QuizResult && (
  <div className="education-quiz-result">
    <span
      className={`education-quiz-status ${
        contracts101QuizPassed ? 'passed' : 'needs-review'
      }`}
    >
      {contracts101QuizPassed
        ? '✓ Assessment Passed'
        : 'Assessment Needs Review'}
    </span>

    <span className="education-quiz-score">
      {contracts101QuizResult.score}/
      {contracts101QuizResult.totalQuestions}
      {' '}
      ({contracts101QuizResult.percentage}%)
    </span>
  </div>
)}

<div className="education-module-actions">
<button
  type="button"
  className="education-module-button education-module-button-secondary"
  onClick={
    contracts101ModuleCompleted
      ? handleReviewContracts101
      : () => navigate('/student/education/contracts')
  }
>
  {contracts101ButtonText}
</button>
</div>
            </div>
          </article>

        </section>
      </main>
    </div>
  );
}

export default EducationDashboardPage;

