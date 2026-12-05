import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthLayout } from '../auth/AuthLayout';
import { GoogleSignInButton } from '../auth/GoogleSignInButton';
import { FieldInput } from '../Field';
import { PasswordField } from '../PasswordField';
import { Button } from '../Button';
import { useAuth } from '../../context/AuthContext';
import { validatePassword, PASSWORD_RULE_TEXT } from '../../lib/password';

// Simple, permissive email shape check - enough to catch obviously invalid
// input client-side so we show one friendly message instead of the backend's
// validation text (and never fire both at once).
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function CreateAccount() {
  const { register, loginWithGoogle } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(null);
    const trimmedEmail = email.trim();
    if (!EMAIL_RE.test(trimmedEmail)) {
      setError('Enter a valid email address.');
      return;
    }
    const trimmedPassword = password.trim();
    const strengthError = validatePassword(trimmedPassword);
    if (strengthError) {
      setError(strengthError);
      return;
    }
    if (trimmedPassword !== confirm.trim()) {
      setError('Passwords do not match');
      return;
    }
    setBusy(true);
    try {
      await register({
        fullName: fullName.trim(),
        email: trimmedEmail,
        password: trimmedPassword,
        role: 'MERCHANT',
      });
      navigate('/app', { replace: true });
    } catch (e: any) {
      setError(e?.message || 'Registration failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Set up your account first. Your store comes next"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <FieldInput label="Full Name" placeholder="Jane Tan" value={fullName} onChange={setFullName} autoComplete="name" required />
        <FieldInput label="Email Address" type="email" placeholder="you@example.com" value={email} onChange={setEmail} autoComplete="email" required />
        <PasswordField label="Password" placeholder={PASSWORD_RULE_TEXT} value={password} onChange={setPassword} autoComplete="new-password" required />
        <PasswordField label="Confirm Password" placeholder="Repeat your password" value={confirm} onChange={setConfirm} autoComplete="new-password" required />

        {error && <p className="text-small" style={{ color: 'var(--error-color)' }}>{error}</p>}

        <Button
          variant="primary"
          fullWidth
          onClick={submit}
          disabled={busy || !fullName || !email || !password || !confirm}
        >
          {busy ? 'Creating account…' : 'Create Account'}
        </Button>

        <GoogleSignInButton
          onCredential={async (idToken) => {
            try {
              await loginWithGoogle(idToken);
              navigate('/app', { replace: true });
            } catch (e: any) {
              setError(e?.message || 'Google sign-in failed');
            }
          }}
        />

        <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', textAlign: 'center' }}>
          <p className="text-small" style={{ color: 'var(--text-secondary)' }}>
            Already have an account?{' '}
            <button
              type="button"
              onClick={() => navigate('/signin')}
              className="text-small"
              style={{ background: 'none', border: 'none', padding: 0, color: 'var(--text-primary)', textDecoration: 'underline', cursor: 'pointer' }}
            >
              Sign in
            </button>
          </p>
        </div>
      </div>
    </AuthLayout>
  );
}
