import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const PENDING_PHONE_KEY = 'trx_register_pending_phone';

export function RegisterPage() {
  const [phone, setPhone] = useState(() => localStorage.getItem(PENDING_PHONE_KEY) ?? '');
  const [sentPhone, setSentPhone] = useState(() => localStorage.getItem(PENDING_PHONE_KEY) ?? '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { startWhatsAppRegistration } = useAuth();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSentPhone('');
    setLoading(true);
    try {
      const result = await startWhatsAppRegistration(phone);
      localStorage.setItem(PENDING_PHONE_KEY, result.phone);
      setPhone(result.phone);
      setSentPhone(result.phone);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'REGISTRATION_FAILED');
    } finally {
      setLoading(false);
    }
  }

  function updatePhone(value: string) {
    setPhone(value);
    setSentPhone('');
    localStorage.removeItem(PENDING_PHONE_KEY);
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
          <input required type="tel" autoComplete="tel" value={phone} onChange={e => updatePhone(e.target.value)} placeholder="+60128894412" className="mt-1 w-full rounded-xl border border-[#D1D1D6] bg-white px-4 py-3 outline-none focus:border-[#007AFF]" />
        </label>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        {sentPhone && <p role="status" className="rounded-xl bg-[#E8F7EE] p-4 text-sm text-[#1C1C1E]">WhatsApp Flow telah dikirim ke {sentPhone}. Buka WhatsApp pada nomor tersebut dan selesaikan formulir. Status ini hanya mencatat pengiriman pesan, bukan konfirmasi bahwa registrasi telah selesai.</p>}
        <button disabled={loading} className="w-full rounded-full bg-[#25D366] py-3.5 text-white font-semibold disabled:opacity-50">
          {loading ? 'Sending WhatsApp Flow…' : 'Continue with WhatsApp'}
        </button>
      </form>
      <p className="text-center text-sm text-[#8E8E93]">Already registered? <Link className="text-[#007AFF] font-semibold" to="/login">Sign in</Link></p>
    </div>
  </div>;
}
