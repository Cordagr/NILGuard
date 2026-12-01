const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

function getUserId(user) {
  const userId = user?.id;

  if (!userId) {
    throw new Error('No signed-in user was found for this session.');
  }

  return userId;
}

async function parseJsonResponse(response) {
  const payload = await response.json().catch(() => ({}));

  if (response.status === 401) {
    window.dispatchEvent(new Event('nilguard:session-expired'));
  }

  if (!response.ok) {
    throw new Error(payload.message || 'Request failed.');
  }

  return payload;
}

export async function listComplianceRequests(user) {
  const userId = getUserId(user);
  const searchParams = new URLSearchParams({ userId });
  const response = await fetch(`${API_BASE_URL}/compliance/requests?${searchParams.toString()}`, {
    credentials: 'include'
  });

  return parseJsonResponse(response);
}

export async function listComplianceOfficers() {
  const response = await fetch(`${API_BASE_URL}/compliance/officers`, {
    credentials: 'include'
  });

  return parseJsonResponse(response);
}

export async function saveComplianceOfficer(email) {
  const response = await fetch(`${API_BASE_URL}/compliance/officers/saved`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    credentials: 'include',
    body: JSON.stringify({ email })
  });

  return parseJsonResponse(response);
}

export async function submitComplianceRequest(
  user,
  contractId,
  leadComplianceUserId,
  complianceUserIds = []
) {
  const userId = getUserId(user);
  const response = await fetch(`${API_BASE_URL}/compliance/requests`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    credentials: 'include',
    body: JSON.stringify({
      userId,
      contractId,
      leadComplianceUserId,
      complianceUserIds
    })
  });

  return parseJsonResponse(response);
}


export async function updateComplianceRequestStatus(
  user,
  requestId,
  status,
  guidelines,
  rejectionReason = ''
) {
  const userId = getUserId(user);

  const response = await fetch(`${API_BASE_URL}/compliance/requests/${requestId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json'
    },
    credentials: 'include',
    body: JSON.stringify({
      userId,
      status,
      guidelines,
      rejectionReason
    })
  });

  return parseJsonResponse(response);
}

export async function saveComplianceGuidelines(user, requestId, guidelines) {
  getUserId(user);
  const response = await fetch(
    `${API_BASE_URL}/compliance/requests/${encodeURIComponent(requestId)}/guidelines`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json'
      },
      credentials: 'include',
      body: JSON.stringify({ guidelines })
    }
  );

  return parseJsonResponse(response);
}

export function getComplianceRequestFileUrl(user, requestId) {
  const userId = getUserId(user);
  const searchParams = new URLSearchParams({ userId });
  return `${API_BASE_URL}/compliance/requests/${encodeURIComponent(requestId)}/file?${searchParams.toString()}`;
}

export async function listComplianceMessages() {
  const response = await fetch(`${API_BASE_URL}/compliance/messages`, {
    credentials: 'include'
  });

  return parseJsonResponse(response);
}

export async function listComplianceNotifications() {
  const response = await fetch(`${API_BASE_URL}/compliance/notifications`, {
    credentials: 'include'
  });

  return parseJsonResponse(response);
}

export async function markComplianceNotificationRead(notificationId) {
  const response = await fetch(
    `${API_BASE_URL}/compliance/notifications/${notificationId}/read`,
    { method: 'PATCH', credentials: 'include' }
  );

  return parseJsonResponse(response);
}

export async function sendComplianceMessage(requestId, subject, body) {
  const response = await fetch(`${API_BASE_URL}/compliance/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    credentials: 'include',
    body: JSON.stringify({ requestId, subject, body })
  });

  return parseJsonResponse(response);
}

export async function markComplianceMessagesRead(requestId) {
  const response = await fetch(
    `${API_BASE_URL}/compliance/messages/${encodeURIComponent(requestId)}/read`,
    {
      method: 'PATCH',
      credentials: 'include'
    }
  );

  return parseJsonResponse(response);
}

export async function createAccountByCompliance(email, password, role) {
  const response = await fetch(`${API_BASE_URL}/compliance/accounts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    credentials: 'include',
    body: JSON.stringify({ email, password, role })
  });

  return parseJsonResponse(response);
}
