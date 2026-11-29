/**
 * Validates environment configuration on server boot.
 * Enforces production refusal if critical secrets are insecure, missing, or placeholders.
 */
export function validateEnvironment() {
  const isProduction = process.env.NODE_ENV === 'production';
  const placeholders = [
    'skinguard_default_secret_key_change_me',
    'super_secret_skinguard_jwt_token_key_32chars_minimum',
    'replace_with_a_secure_random_jwt_secret_at_least_32_characters',
    'skinguard_shared_ml_secret_key_change_in_production',
    'change_this_secret',
    'secret',
    'jwt_secret',
    '12345678901234567890123456789012',
  ];

  if (isProduction) {
    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret || jwtSecret.length < 32 || placeholders.includes(jwtSecret)) {
      throw new Error(
        'FATAL SECURITY ERROR: Server startup refused in production. JWT_SECRET must be at least 32 characters long and cannot be a default placeholder.'
      );
    }

    const mlApiKey = process.env.ML_API_KEY;
    if (!mlApiKey || mlApiKey.length < 32 || placeholders.includes(mlApiKey)) {
      throw new Error(
        'FATAL SECURITY ERROR: Server startup refused in production. ML_API_KEY must be at least 32 characters long and cannot be a default placeholder.'
      );
    }
  }
}

