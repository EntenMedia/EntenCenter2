export type NetworkErrorCategory =
  | 'offline'
  | 'nas_unreachable'
  | 'timeout'
  | 'auth_expired'
  | 'server_error'
  | 'unknown';

export interface ClassifiedNetworkError {
  category: NetworkErrorCategory;
  title: string;
  message: string;
  hint?: string;
  statusCode?: number;
  retryable: boolean;
  requiresReauth: boolean;
  rawMessage?: string;
}

export class HttpStatusError extends Error {
  status: number;
  constructor(status: number, message?: string) {
    super(message || `HTTP ${status}`);
    this.name = 'HttpStatusError';
    this.status = status;
  }
}

export function isClassifiedNetworkError(value: unknown): value is ClassifiedNetworkError {
  return Boolean(
    value &&
      typeof value === 'object' &&
      'category' in value &&
      'title' in value &&
      'message' in value &&
      'retryable' in value
  );
}

export function extractHttpStatusFromError(err: unknown): number | undefined {
  if (!err) return undefined;
  if (err instanceof HttpStatusError) return err.status;
  if (typeof err === 'object' && 'status' in err) {
    const status = (err as { status?: unknown }).status;
    if (typeof status === 'number' && Number.isFinite(status)) return status;
  }
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const match = msg.match(/\bHTTP\s+(\d{3})\b/i);
  if (match) {
    const code = Number(match[1]);
    if (Number.isFinite(code)) return code;
  }
  return undefined;
}

export function classifyNetworkError(
  err: unknown,
  contextLabel?: string
): ClassifiedNetworkError {
  if (isClassifiedNetworkError(err)) {
    return err;
  }

  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : err && typeof err === 'object' && 'error' in err && typeof (err as { error?: unknown }).error === 'string'
          ? (err as { error: string }).error
          : '';
  const lower = rawMessage.toLowerCase();
  const statusCode = extractHttpStatusFromError(err);
  const browserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

  if (
    browserOffline ||
    /err_internet_disconnected|network is offline|kein internet|kein wlan|offline/.test(lower)
  ) {
    return {
      category: 'offline',
      title: 'Kein Internet oder WLAN',
      message:
        'Es besteht aktuell keine Netzwerkverbindung. Prüfe bitte deine WLAN- oder Internetverbindung.',
      hint: 'Bereits geladene Inhalte und lokale Downloads bleiben weiterhin verfügbar.',
      statusCode,
      retryable: true,
      requiresReauth: false,
      rawMessage: rawMessage || undefined,
    };
  }

  const errName = err instanceof Error ? err.name : '';
  if (
    statusCode === 401 ||
    errName === 'GoogleDriveAuthExpiredError' ||
    /token.*ungültig|sitzung.*abgelaufen|anmeldung abgelaufen|unauthorized|auth.*expired|nicht autorisiert|ungültige sitzung/.test(
      lower
    )
  ) {
    return {
      category: 'auth_expired',
      title: 'Anmeldung abgelaufen',
      message:
        'Deine Sitzung oder das Anmelde-Token ist abgelaufen. Bitte melde dich erneut an.',
      hint: 'Nach der erneuten Anmeldung werden deine Daten sofort wieder geladen.',
      statusCode: statusCode ?? 401,
      retryable: false,
      requiresReauth: true,
      rawMessage: rawMessage || undefined,
    };
  }

  if (
    errName === 'AbortError' ||
    errName === 'TimeoutError' ||
    statusCode === 408 ||
    statusCode === 504 ||
    /zeitüberschreitung|timeout|timed out|aborted/.test(lower)
  ) {
    return {
      category: 'timeout',
      title: 'Zeitüberschreitung',
      message:
        'Die Anfrage hat zu lange gedauert. Möglicherweise befindet sich dein NAS noch im Ruhemodus oder ist stark ausgelastet.',
      hint: 'Versuche es in wenigen Sekunden erneut.',
      statusCode,
      retryable: true,
      requiresReauth: false,
      rawMessage: rawMessage || undefined,
    };
  }

  if ((statusCode !== undefined && statusCode >= 500) || /serverfehler|internal server error|bad gateway|service unavailable/.test(lower)) {
    return {
      category: 'server_error',
      title: 'Serverfehler auf dem NAS',
      message:
        'Das NAS-Backend hat einen unerwarteten Fehler zurückgemeldet.',
      hint: statusCode ? `Fehlercode: HTTP ${statusCode}` : 'Bitte versuche es gleich erneut.',
      statusCode,
      retryable: true,
      requiresReauth: false,
      rawMessage: rawMessage || undefined,
    };
  }

  if (
    err instanceof TypeError ||
    /failed to fetch|networkerror|load failed|econnrefused|enotfound|ehostunreach|err_connection|err_name_not_resolved|nas.*nicht erreichbar|netzwerkfehler|keine verbindung/.test(
      lower
    )
  ) {
    return {
      category: 'nas_unreachable',
      title: 'NAS nicht erreichbar',
      message:
        'Dein NAS antwortet derzeit nicht. Prüfe bitte, ob das NAS eingeschaltet ist und dein Gerät mit demselben Netzwerk verbunden ist.',
      hint: 'Falls das NAS im Ruhemodus ist, kann das Aufwecken einen Moment dauern.',
      statusCode,
      retryable: true,
      requiresReauth: false,
      rawMessage: rawMessage || undefined,
    };
  }

  const label = contextLabel ? `${contextLabel} konnte nicht geladen werden` : 'Verbindungsfehler';
  return {
    category: 'unknown',
    title: label,
    message:
      rawMessage && rawMessage.length > 0 && rawMessage.length < 220
        ? rawMessage
        : 'Beim Laden der Daten ist ein unerwarteter Fehler aufgetreten.',
    statusCode,
    retryable: true,
    requiresReauth: false,
    rawMessage: rawMessage || undefined,
  };
}

export const DEFAULT_NETWORK_RETRY_DELAYS_MS = [2000, 5000, 10000];

export interface RetryBackoffOptions {
  delaysMs?: number[];
  signal?: AbortSignal;
  contextLabel?: string;
  shouldRetry?: (classified: ClassifiedNetworkError, rawError: unknown, attempt: number) => boolean;
  onRetryScheduled?: (info: {
    attempt: number;
    maxAttempts: number;
    delayMs: number;
    error: ClassifiedNetworkError;
  }) => void;
}

function waitWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (!signal) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }
  if (signal.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function retryWithBackoff<T>(
  fn: (attempt: number) => Promise<T>,
  options?: RetryBackoffOptions
): Promise<T> {
  const delays = options?.delaysMs ?? DEFAULT_NETWORK_RETRY_DELAYS_MS;
  const maxRetries = delays.length;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (options?.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    try {
      return await fn(attempt);
    } catch (err) {
      if (options?.signal?.aborted) {
        throw err;
      }
      const classified = classifyNetworkError(err, options?.contextLabel);
      const canRetryDefault =
        classified.retryable &&
        !classified.requiresReauth &&
        classified.category !== 'offline';
      const allowRetry = options?.shouldRetry
        ? options.shouldRetry(classified, err, attempt)
        : canRetryDefault;

      if (!allowRetry || attempt >= maxRetries) {
        throw classified;
      }

      const delayMs = delays[attempt] ?? delays[delays.length - 1] ?? 5000;
      options?.onRetryScheduled?.({
        attempt: attempt + 1,
        maxAttempts: maxRetries,
        delayMs,
        error: classified,
      });
      await waitWithSignal(delayMs, options?.signal);
    }
  }

  throw classifyNetworkError(new Error('Unbekannter Fehler'), options?.contextLabel);
}

export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init?: RequestInit,
  timeoutMs = 12000
): Promise<Response> {
  const controller = new AbortController();
  const outerSignal = init?.signal;
  if (outerSignal?.aborted) {
    controller.abort(outerSignal.reason);
  }
  const onOuterAbort = () => controller.abort(outerSignal?.reason);
  outerSignal?.addEventListener('abort', onOuterAbort, { once: true });

  const timer = window.setTimeout(() => {
    controller.abort(new DOMException('Zeitüberschreitung bei der Netzwerkanfrage', 'TimeoutError'));
  }, timeoutMs);

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
    outerSignal?.removeEventListener('abort', onOuterAbort);
  }
}
