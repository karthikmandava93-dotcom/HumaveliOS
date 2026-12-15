const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
const TOKEN_KEY = 'humavelios_access_token';

export function getStoredToken() {
  try {
    return window.sessionStorage.getItem(TOKEN_KEY) || window.localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredToken(token) {
  try {
    if (!token) {
      window.sessionStorage.removeItem(TOKEN_KEY);
      window.localStorage.removeItem(TOKEN_KEY);
      return;
    }
    window.sessionStorage.setItem(TOKEN_KEY, token);
  } catch {
    // Ignore storage errors
  }
}

export class ApiError extends Error {
  constructor(message, status, detail) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

function parseDetail(data, fallback) {
  if (!data) return fallback;
  if (typeof data.detail === 'string') return data.detail;
  if (Array.isArray(data.detail)) {
    return data.detail
      .map((item) => item?.msg || item?.message || JSON.stringify(item))
      .join('; ');
  }
  if (typeof data.message === 'string') return data.message;
  return fallback;
}

export async function apiRequest(path, { method = 'GET', body, auth = true, signal } = {}) {
  const headers = {
    Accept: 'application/json',
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (auth) {
    const token = getStoredToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path.startsWith('/') ? path : `/${path}`}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError(
      'Unable to reach the HumaveliOS API server. Confirm the FastAPI backend is running.',
      0,
      null
    );
  }

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : null;

  if (!response.ok) {
    const msg = parseDetail(data, `Request failed with status ${response.status}`);
    throw new ApiError(msg, response.status, data);
  }

  return data;
}


export async function downloadHRDocument(id,version){
  const token=getStoredToken();
  const response=await fetch(API_BASE+'/hr-documents/'+Number(id)+'/pdf?version='+Number(version),{headers:{Accept:'application/pdf',...(token?{Authorization:'Bearer '+token}:{})},credentials:'same-origin',cache:'no-store'});
  if(!response.ok)throw new ApiError('Document download denied or unavailable',response.status,null);
  if(!response.headers.get('content-type')?.includes('application/pdf'))throw new Error('Unexpected document format');
  const url=URL.createObjectURL(await response.blob());
  const link=document.createElement('a');link.href=url;link.download='hr-document-'+id+'-v'+version+'.pdf';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export async function downloadPayslip(id,signal){
  if(!Number.isSafeInteger(id)||id<1)throw new Error('Invalid salary statement reference');
  const token=getStoredToken();
  const response=await fetch(API_BASE+'/payroll/payslips/'+id+'/pdf',{headers:{Accept:'application/pdf',...(token?{Authorization:'Bearer '+token}:{})},credentials:'same-origin',cache:'no-store',signal});
  if(!response.ok)throw new ApiError('Salary statement download denied or unavailable',response.status,null);
  if(!response.headers.get('content-type')?.startsWith('application/pdf'))throw new Error('Unexpected salary statement format');
  const blob=await response.blob();
  if(signal?.aborted)return;
  const url=URL.createObjectURL(blob);
  try{const link=document.createElement('a');link.href=url;link.download='payslip-'+id+'.pdf';document.body.appendChild(link);link.click();link.remove();}
  finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
}
