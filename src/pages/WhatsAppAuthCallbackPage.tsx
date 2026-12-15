import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

export function WhatsAppAuthCallbackPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState('');

  useEffect(() => {
    const token = params.get('token');
    if (!token) { setError('Login token is missing.'); return; }
    fetch('https://axednjikcambzbkxyqpp.supabase.co/functions/v1/trx-whatsapp-login-exchange?token=' + encodeURIComponent(token))
      .then(async response => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error ?? 'LOGIN_FAILED');
        sessionStorage.setItem('trx_auth_token', body.token);
        sessionStorage.setItem('trx_auth_customer', JSON.stringify(body.customer));
        navigate('/profile', { replace: true });
      })
      .catch(err => setError(err instanceof Error ? err.message : 'LOGIN_FAILED'));
  }, [navigate, params]);

  return <div className="min-h-full px-5 py-16 flex items-center justify-center">
    <div className="text-center space-y-3">
      <h1 className="text-xl font-bold text-[#1C1C1E]">{error ? 'Login failed' : 'Signing you in…'}</h1>
      <p className="text-sm text-[#8E8E93]">{error || 'Please wait while WhatsApp confirms your session.'}</p>
    </div>
  </div>;
}
