import { useState } from 'react';
import { Link } from 'react-router-dom';

const START_URL = 'https://axednjikcambzbkxyqpp.supabase.co/functions/v1/trx-whatsapp-register-start';

export function RegisterPage() {
  const [phone, setPhone] = useState('');
  const [whatsappUrl, setWhatsappUrl] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setWhatsappUrl('');
    setLoading(true);
    try {
      const response = await fetch(START_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? 'REGISTRATION_FAILED');
      if (!body.whatsapp_url) throw new Error('WHATSAPP_NUMBER_NOT_CONFIGURED');
      setWhatsappUrl(body.whatsapp_url);
      window.open(body.whatsapp_url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'REGISTRATION_FAILED');
    } finally {
      setLoading(false);
    }
  }

  return <div className="min-h-full px-5 py-10 flex flex-col justify-center">
    <div className="w-full max-w-sm mx-auto space-y-6">
      <div>
        <p className="text-sm text-[#8E8E93]">Apple The Exchange TRX</p>
        <h1 className="text-3xl font-bold text-[#1C1C1E] mt-1">Create account</h1>
        <p className="text-sm text-[#8E8E93] mt-2">Enter your phone number to continue with WhatsApp.</p>
      </div>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium text-[#3A3A3C]">
          Phone number
          <input required type="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+60128894412" className="mt-1 w-full rounded-xl border border-[#D1D1D6] bg-white px-4 py-3 outline-none focus:border-[#007AFF]" />
        </label>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        {whatsappUrl && <p className="rounded-xl bg-[#E8F7EE] p-4 text-sm text-[#1C1C1E]">WhatsApp dibuka. Kirim pesan REGISTER untuk melanjutkan.</p>}
        <button disabled={loading} className="w-full rounded-full bg-[#25D366] py-3.5 text-white font-semibold disabled:opacity-50">
          {loading ? 'Preparing WhatsApp…' : 'Continue with WhatsApp'}
        </button>
      </form>
      <p className="text-center text-sm text-[#8E8E93]">Already registered? <Link className="text-[#007AFF] font-semibold" to="/login">Sign in</Link></p>
    </div>
  </div>;
}
