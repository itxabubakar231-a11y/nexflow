import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { Brand } from '../components/Brand';
import { AuthWorkflowVisual } from '../modules/auth/AuthWorkflowVisual';
import '../styles/auth.css';

export type AuthViewMode = 'login' | 'signup' | 'forgot-password' | 'reset-password';

interface AuthPageProps {
  initialMode?: AuthViewMode;
  initialInviteToken?: string;
  onModeChange?: (mode: AuthViewMode) => void;
  onContinueToWorkspace?: () => void;
}

const copy = {
  login: ['Welcome back', 'Sign in to your NexFlow workspace.', 'Sign in', 'Signing in…'],
  signup: [
    'Create your account',
    'Set up your workspace or join your team.',
    'Create account',
    'Creating account…',
  ],
  'forgot-password': [
    'Reset your password',
    'Enter your email to receive a recovery link.',
    'Send reset link',
    'Sending link…',
  ],
  'reset-password': [
    'Set a new password',
    'Choose a password you haven’t used before.',
    'Update password',
    'Updating password…',
  ],
};
type FieldName = 'fullName' | 'email' | 'password' | 'confirm' | 'workspaceName' | 'inviteToken';
type Issues = Partial<Record<FieldName, string>>;
function strength(value: string) {
  if (value.length < 8) return 'Use at least 8 characters.';
  const variety = [/[A-Z]/, /[a-z]/, /[0-9]/, /[^a-zA-Z0-9]/].filter((re) => re.test(value)).length;
  return [
    '',
    'Weak · Mix in numbers or symbols.',
    'Fair · Try a longer passphrase.',
    'Good password strength',
    'Strong password',
  ][variety];
}

export function AuthPage({
  initialMode = 'login',
  initialInviteToken = '',
  ...props
}: AuthPageProps) {
  const { isRecoveryMode } = useAuth();
  const mode = isRecoveryMode ? 'reset-password' : initialMode;
  const [email, setEmail] = useState('');
  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = copy[mode][0] + ' · NexFlow';
    document.querySelector<HTMLElement>('.auth-form h1')?.focus({ preventScroll: true });
    return () => {
      document.title = 'NexFlow';
    };
  }, [mode]);
  return (
    <main className="auth-page">
      <section className="auth-story" aria-label="NexFlow">
        <Brand />
        <p>
          Clarity in every
          <br />
          business <em>decision.</em>
        </p>
        <AuthWorkflowVisual />
      </section>
      <div className="auth-paper">
        <AuthForm
          key={mode}
          mode={mode}
          email={email}
          onEmail={setEmail}
          initialInviteToken={initialInviteToken}
          {...props}
        />
      </div>
    </main>
  );
}

function AuthForm({
  mode,
  email,
  onEmail,
  initialInviteToken = '',
  onModeChange,
  onContinueToWorkspace,
}: AuthPageProps & { mode: AuthViewMode; email: string; onEmail: (v: string) => void }) {
  const auth = useAuth();
  const login = mode === 'login',
    signup = mode === 'signup',
    reset = mode === 'reset-password';
  const [title, subtitle, submit, pending] = copy[mode];
  const [remember, setRemember] = useState(auth.rememberMe);
  const [values, setValues] = useState({
    fullName: '',
    workspaceName: '',
    password: '',
    confirm: '',
    inviteToken: initialInviteToken,
  });
  const [visible, setVisible] = useState<Partial<Record<FieldName, boolean>>>({});
  const [errors, setErrors] = useState<Issues>({});
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState<'submit' | 'resend' | null>(null);
  const [resend, setResend] = useState(false);
  useEffect(() => {
    setValues((old) => ({ ...old, inviteToken: initialInviteToken }));
  }, [initialInviteToken]);
  const change = (next: AuthViewMode) => {
    if (reset) auth.clearRecoveryMode();
    onModeChange?.(next);
  };
  async function send(event: FormEvent, again = false) {
    event.preventDefault();
    if (busy) return;
    const { fullName, password, confirm, inviteToken, workspaceName } = values;
    setError('');
    setSuccess('');
    const issues: Issues = {};
    if (signup && !again && !fullName.trim()) issues.fullName = 'Enter your full name.';
    if (!reset && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
      issues.email = 'Enter a valid email address.';
    if (!again) {
      if (login && !password) issues.password = 'Enter your password.';
      if (signup || reset) {
        if (password.length < 8) issues.password = 'Use at least 8 characters.';
        if (!confirm || confirm !== password) issues.confirm = 'The passwords don’t match.';
      }
    }
    setErrors(issues);
    const first = Object.keys(issues)[0];
    if (first) {
      document.getElementById('auth-' + first)?.focus();
      return;
    }
    if (!auth.isAuthConfigured) {
      setError('Authentication is unavailable. Connect Supabase to use this form.');
      return;
    }
    if (reset && !auth.session) {
      setError('Open a valid recovery link from your email to change your password.');
      return;
    }
    setBusy(again ? 'resend' : 'submit');
    setResend(again);
    try {
      if (again) {
        await auth.resendConfirmation(email);
        setSuccess('Confirmation sent. Check your inbox.');
      } else if (login) await auth.signIn(email, password, remember);
      else if (signup) {
        const outcome = await auth.signUp({
          email,
          password,
          fullName,
          inviteToken,
          workspaceName,
        });
        setResend(outcome.needsEmailConfirmation);
        setSuccess(outcome.message);
      } else if (reset) {
        await auth.updatePassword(password);
        setSuccess('Your password has been updated.');
      } else {
        await auth.requestPasswordReset(email);
        setSuccess('If your email is registered, you’ll receive a reset link shortly.');
      }
      setValues((prev) => ({ ...prev, password: '', confirm: '' }));
    } catch (e) {
      const msg =
        e instanceof Error ? e.message : 'Unable to complete this request. Please try again.';
      setError(msg);
      if (login && /not confirmed/i.test(msg)) setResend(true);
    } finally {
      setBusy(null);
    }
  }
  function field(
    name: FieldName,
    label: string,
    placeholder: string,
    autoComplete: string,
    optional = false
  ) {
    const id = 'auth-' + name;
    const secret = name === 'password' || name === 'confirm';
    const hint = name === 'password' && !login;
    const issue = errors[name];
    const value = name === 'email' ? email : values[name];
    return (
      <div className="auth-field">
        <label htmlFor={id}>
          {label}
          {optional && <span>Optional</span>}
        </label>
        <div className="auth-control">
          <input
            id={id}
            name={name}
            type={secret && !visible[name] ? 'password' : name === 'email' ? 'email' : 'text'}
            placeholder={placeholder}
            autoComplete={autoComplete}
            required={!optional}
            aria-invalid={!!issue}
            aria-describedby={issue || hint ? id + '-hint' : undefined}
            value={value}
            onChange={(e) => {
              const next = e.currentTarget.value;
              if (name === 'email') {
                onEmail(next);
                setResend(false);
              } else setValues((prev) => ({ ...prev, [name]: next }));
              setErrors((prev) => ({
                ...prev,
                [name]: undefined,
                ...(name === 'password' ? { confirm: undefined } : {}),
              }));
              setError('');
              setSuccess('');
            }}
          />
          {secret && (
            <button
              className="auth-eye"
              type="button"
              aria-label={(visible[name] ? 'Hide ' : 'Show ') + label.toLowerCase()}
              aria-controls={id}
              onClick={() => setVisible((old) => ({ ...old, [name]: !old[name] }))}
            >
              {visible[name] ? <EyeOff /> : <Eye />}
            </button>
          )}
        </div>
        {(issue || hint) && (
          <p id={id + '-hint'} className={issue ? 'auth-error' : 'auth-hint'} aria-live="polite">
            {issue || strength(value)}
          </p>
        )}
      </div>
    );
  }
  return (
    <form className={'auth-form ' + mode} noValidate onSubmit={send} aria-busy={!!busy}>
      <header>
        <h1 tabIndex={-1}>{title}</h1>
        <p>{subtitle}</p>
      </header>
      <fieldset disabled={!!busy}>
        {signup && field('fullName', 'Full name', 'Your full name', 'name')}
        {!reset && field('email', 'Email address', 'you@company.com', 'email')}
        {signup &&
          (initialInviteToken
            ? field('inviteToken', 'Invitation token', 'Paste your invitation token', 'off', true)
            : field(
                'workspaceName',
                'Workspace name',
                'Company or team name',
                'organization',
                true
              ))}
        {(login || signup || reset) &&
          field(
            'password',
            reset ? 'New password' : 'Password',
            login ? 'Enter your password' : 'Create a password',
            login ? 'current-password' : 'new-password'
          )}
        {(signup || reset) &&
          field('confirm', 'Confirm password', 'Repeat your password', 'new-password')}
        {signup && !initialInviteToken && (
          <details>
            <summary>Have an invitation token?</summary>
            {field('inviteToken', 'Invitation token', 'Paste your invitation token', 'off', true)}
          </details>
        )}
        {login && (
          <div className="auth-options">
            <label>
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />
              Remember me
            </label>
            <button type="button" onClick={() => change('forgot-password')}>
              Forgot password?
            </button>
          </div>
        )}
        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}
        {success && <p role="status">{success}</p>}
        {resend && (
          <button type="button" onClick={(e) => send(e, true)}>
            {busy === 'resend' ? 'Sending…' : 'Resend confirmation email'}
          </button>
        )}
        {reset && success ? (
          <button type="button" className="auth-submit" onClick={() => change('login')}>
            Continue to workspace <ArrowRight />
          </button>
        ) : (
          <button className="auth-submit" type="submit" disabled={!auth.isAuthConfigured}>
            {busy === 'submit' ? pending : submit}
            {busy === 'submit' ? <Loader2 className="animate-spin" /> : <ArrowRight />}
          </button>
        )}
        <p className="auth-switch">
          {login ? 'New to NexFlow? ' : signup ? 'Already have an account? ' : ''}
          <button type="button" onClick={() => change(login ? 'signup' : 'login')}>
            {login ? (
              'Create an account'
            ) : signup ? (
              'Sign in'
            ) : (
              <>
                <ArrowLeft /> Back to sign in
              </>
            )}
          </button>
        </p>
      </fieldset>
      {!auth.isAuthConfigured && (
        <aside>
          Supabase Auth is not configured.
          {onContinueToWorkspace && (
            <button
              type="button"
              onClick={() => {
                auth.clearRecoveryMode();
                onContinueToWorkspace();
              }}
            >
              Back to workspace <ArrowRight />
            </button>
          )}
        </aside>
      )}
    </form>
  );
}
