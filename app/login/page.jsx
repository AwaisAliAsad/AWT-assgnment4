'use client';
import { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    const res = await fetch('/api/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    const data = await res.json();
    if (!res.ok) return setError(data.error);
    localStorage.setItem('awaaz_token', data.token);
    localStorage.setItem('awaaz_role', data.role);
    document.cookie = `awaaz_role=${data.role}; path=/`;
    router.push(params.get('next') || '/dashboard');
  }

  return (
    <form className="login" onSubmit={submit}>
      <h1>🎙️ Awaaz — owner login</h1>
      <input type="password" placeholder="Owner password" value={password}
        onChange={(e) => setPassword(e.target.value)} autoFocus />
      <button type="submit">Log in</button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
