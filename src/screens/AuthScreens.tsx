import { useState, type FormEvent, type ReactNode } from "react";
import { loginAdmin, type SessionUser } from "../lib/auth.ts";

type HomeProps = {
  onEnter: () => void;
};

export function HomeScreen({ onEnter }: HomeProps) {
  return (
    <AuthLayout lead="Откройте список разделов.">
      <div className="form">
        <button type="button" className="primary" onClick={onEnter}>
          Вход
        </button>
      </div>
    </AuthLayout>
  );
}

type LoginProps = {
  onLoggedIn: (user: SessionUser) => void;
  onCancel: () => void;
};

export function LoginScreen({ onLoggedIn, onCancel }: LoginProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setPending(true);
    const result = await loginAdmin({ email, password });
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    onLoggedIn(result.user);
  }

  return (
    <AuthLayout
      title="Вход администратора"
      lead="Портал открыт без входа. Авторизация нужна только администратору."
    >
      <form className="form" onSubmit={onSubmit} data-testid="login-form">
        <label>
          Почта
          <span className="field">
            <input
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </span>
        </label>
        <label>
          Пароль
          <span className="field">
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </span>
        </label>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="primary" disabled={pending}>
          {pending ? "Вход…" : "Войти"}
        </button>
        <button type="button" className="text-button" onClick={onCancel}>
          Продолжить без входа
        </button>
      </form>
    </AuthLayout>
  );
}

function AuthLayout({
  title,
  lead,
  children,
}: {
  title?: string;
  lead: string;
  children: ReactNode;
}) {
  return (
    <main className="auth">
      <section className="auth-intro">
        <h1 className="auth-title">
          <span
            className="portal-tip"
            tabIndex={0}
            data-hint="разрыв в пространстве-времени, искусственного или естественного происхождения, позволяющий информации мгновенно перемещаться между двумя точками пространства или времени"
          >
            Портал dBase
          </span>
        </h1>
        <p>{lead}</p>
      </section>
      <section className="card">
        {title ? <h2>{title}</h2> : null}
        {children}
      </section>
    </main>
  );
}
