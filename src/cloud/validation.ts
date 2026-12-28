import type { FirebaseWebConfig } from './contracts';

export interface ConfigValidationResult {
  valid: boolean;
  config: FirebaseWebConfig | null;
  errors: string[];
  warnings: string[];
}

const FORBIDDEN_SECRET_KEYS = [
  'private_key',
  'private_key_id',
  'client_email',
  'client_id',
  'token_uri',
  'auth_provider_x509_cert_url',
  'client_x509_cert_url',
  'universe_domain',
  'service_account',
  'admin_sdk',
  'refresh_token',
];

/**
 * Accepts either a raw JSON object string or a JavaScript `const firebaseConfig = { ... };` snippet.
 * Strictly rejects service-account JSON or private keys before initializing Firebase.
 */
export function parseFirebaseConfigInput(rawInput: string): ConfigValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      valid: false,
      config: null,
      errors: ['Configuration input is empty. Paste your Firebase Web app config object.'],
      warnings,
    };
  }

  // Detect service account / private keys immediately
  const lower = trimmed.toLowerCase();
  for (const forbidden of FORBIDDEN_SECRET_KEYS) {
    if (lower.includes(`"${forbidden}"`) || lower.includes(`'${forbidden}'`) || lower.includes(`${forbidden}:`)) {
      return {
        valid: false,
        config: null,
        errors: [
          `Security rejection: detected privileged credential field "${forbidden}". Never paste Firebase Admin SDK or service-account private keys into the browser.`,
        ],
        warnings,
      };
    }
  }
  if (trimmed.includes('BEGIN PRIVATE KEY') || trimmed.includes('gserviceaccount.com')) {
    return {
      valid: false,
      config: null,
      errors: [
        'Security rejection: private key / service account material detected. Only public Firebase Web SDK configuration is permitted.',
      ],
      warnings,
    };
  }

  // Try strict JSON first, then safely normalize a JS object snippet from Firebase Console
  let parsed: Record<string, unknown> | null = null;
  try {
    const jsonVal = JSON.parse(trimmed);
    if (jsonVal && typeof jsonVal === 'object' && !Array.isArray(jsonVal)) {
      parsed = jsonVal as Record<string, unknown>;
    }
  } catch {
    // Extract object body `{ ... }` from pasted Firebase Console snippet
    const braceStart = trimmed.indexOf('{');
    const braceEnd = trimmed.lastIndexOf('}');
    if (braceStart !== -1 && braceEnd > braceStart) {
      let body = trimmed.slice(braceStart, braceEnd + 1);
      // Strip single-line JS comments
      body = body.replace(/\/\/[^\n]*/g, '');
      // Quote unquoted keys and convert single quotes to double quotes, strip trailing commas
      body = body
        .replace(/([{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":')
        .replace(/'([^']*)'/g, '"$1"')
        .replace(/,\s*([}\]])/g, '$1');
      try {
        const recovered = JSON.parse(body);
        if (recovered && typeof recovered === 'object' && !Array.isArray(recovered)) {
          parsed = recovered as Record<string, unknown>;
        }
      } catch {
        // handled below
      }
    }
  }

  if (!parsed) {
    return {
      valid: false,
      config: null,
      errors: ['Could not parse configuration. Provide valid JSON or copy the firebaseConfig object from Firebase Console.'],
      warnings,
    };
  }

  return validateFirebaseConfigObject(parsed);
}

/** Validates required fields and format constraints on a Firebase Web configuration object. */
export function validateFirebaseConfigObject(obj: Record<string, unknown>): ConfigValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_SECRET_KEYS.includes(key.toLowerCase())) {
      errors.push(`Security rejection: forbidden field "${key}" must never be supplied to the browser client.`);
    }
  }
  if (obj.type === 'service_account') {
    errors.push('Security rejection: type "service_account" is not allowed. Use a Firebase Web app configuration.');
  }

  const getStr = (k: string): string => (typeof obj[k] === 'string' ? (obj[k] as string).trim() : '');

  const apiKey = getStr('apiKey');
  const authDomain = getStr('authDomain');
  const projectId = getStr('projectId');
  const appId = getStr('appId');
  const storageBucket = getStr('storageBucket') || undefined;
  const messagingSenderId = getStr('messagingSenderId') || undefined;
  const measurementId = getStr('measurementId') || undefined;
  const appCheckSiteKey = getStr('appCheckSiteKey') || undefined;

  if (!apiKey) {
    errors.push('Missing required field "apiKey".');
  } else if (apiKey.length < 16 || /\s/.test(apiKey)) {
    errors.push('"apiKey" looks malformed (expected a Firebase Web API key without whitespace).');
  } else if (apiKey.includes('MY_') || apiKey.includes('YOUR_') || apiKey === 'demo') {
    errors.push('"apiKey" contains a placeholder value. Replace it with your real Firebase Web API key.');
  }

  if (!projectId) {
    errors.push('Missing required field "projectId".');
  } else if (!/^[a-z0-9][a-z0-9-]{4,30}$/.test(projectId)) {
    errors.push('"projectId" must be 5-31 lowercase letters, digits, or hyphens.');
  }

  if (!authDomain) {
    errors.push('Missing required field "authDomain" (usually "<projectId>.firebaseapp.com").');
  } else if (!authDomain.includes('.')) {
    errors.push('"authDomain" must be a valid domain name (e.g. my-project.firebaseapp.com).');
  }

  if (!appId) {
    errors.push('Missing required field "appId" (usually "1:...:web:...").');
  } else if (!/^1:\d+:web:[a-zA-Z0-9]+$/.test(appId)) {
    warnings.push('"appId" does not match the standard Firebase Web App ID format (1:<sender>:web:<hash>).');
  }

  if (!storageBucket) {
    warnings.push('No "storageBucket" provided — optional Firebase Storage asset features will be marked unconfigured.');
  }
  if (!appCheckSiteKey) {
    warnings.push('No App Check site key configured — recommended for production abuse protection.');
  }

  if (errors.length > 0) {
    return { valid: false, config: null, errors, warnings };
  }

  return {
    valid: true,
    config: {
      apiKey,
      authDomain,
      projectId,
      appId,
      ...(storageBucket ? { storageBucket } : {}),
      ...(messagingSenderId ? { messagingSenderId } : {}),
      ...(measurementId ? { measurementId } : {}),
      ...(appCheckSiteKey ? { appCheckSiteKey } : {}),
    },
    errors,
    warnings,
  };
}

export interface ClassifiedCloudError {
  code: string;
  category: 'quota' | 'permission' | 'auth' | 'network' | 'config' | 'unavailable' | 'unknown';
  userMessage: string;
  remediation: string;
}

/** Classifies Firebase/network errors into actionable, plain-language diagnostics. */
export function classifyCloudError(err: unknown): ClassifiedCloudError {
  const rawCode =
    typeof err === 'object' && err !== null && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : 'unknown';
  const rawMessage =
    err instanceof Error ? err.message : typeof err === 'string' ? err : 'Unexpected cloud error';

  const code = rawCode.toLowerCase();

  if (code.includes('resource-exhausted') || rawMessage.toLowerCase().includes('quota')) {
    return {
      code: rawCode,
      category: 'quota',
      userMessage: 'Firebase project quota exhausted or rate-limited.',
      remediation: 'Check your Firebase Console usage tab (Spark/Blaze limits). Local play continues safely in fallback cache.',
    };
  }
  if (code.includes('permission-denied')) {
    return {
      code: rawCode,
      category: 'permission',
      userMessage: 'Access denied by Firestore Security Rules.',
      remediation: 'Deploy the recommended ownership-checked Firestore Security Rules from Documentation → Security Model.',
    };
  }
  if (
    code.includes('invalid-api-key') ||
    code.includes('configuration-not-found') ||
    code.includes('project-not-found') ||
    code.includes('api-key-not-valid')
  ) {
    return {
      code: rawCode,
      category: 'config',
      userMessage: 'Firebase project configuration is invalid or the service is not enabled.',
      remediation: 'Verify apiKey, projectId, and ensure Authentication and Firestore are enabled in Firebase Console.',
    };
  }
  if (code.includes('operation-not-allowed')) {
    return {
      code: rawCode,
      category: 'auth',
      userMessage: 'This sign-in method is disabled in your Firebase project.',
      remediation: 'Enable Anonymous or Email/Password sign-in under Firebase Console → Authentication → Sign-in method.',
    };
  }
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found')) {
    return {
      code: rawCode,
      category: 'auth',
      userMessage: 'Invalid email or password.',
      remediation: 'Check your credentials or switch to Register to create an account in your Firebase project.',
    };
  }
  if (code.includes('email-already-in-use')) {
    return {
      code: rawCode,
      category: 'auth',
      userMessage: 'An account already exists for this email address.',
      remediation: 'Switch to Sign In instead of Register.',
    };
  }
  if (code.includes('network-request-failed') || code.includes('unavailable') || code.includes('failed-precondition')) {
    return {
      code: rawCode,
      category: 'network',
      userMessage: 'Cloud service is temporarily unreachable or offline.',
      remediation: 'Check your internet connection, ad blockers, and Firestore database creation status.',
    };
  }

  return {
    code: rawCode,
    category: 'unknown',
    userMessage: rawMessage,
    remediation: 'Open Diagnostics to check Auth, Firestore, and Storage availability individually.',
  };
}
