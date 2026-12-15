import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function RegisterPage() {
  const { register, loading } = useAuth();
  const [whatsappUrl,setWhatsappUrl]=useState('');
  const [name,setName]=useState('');
  const [phone,setPhone]=useState('');
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [error,setError]=useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError('');
    try { const url = await register(name,phone,password,email || undefined); setWhatsappUrl(url || ''); }
    catch(err) { setError(err instanceof Error ? err.message : 'REGISTER_FAILED'); }
  }
  return <div className="min-h-full px-5 py-10 flex flex-col justify-center">
    <div className="w-full max-w-sm mx-auto space-y-6">
      <div><p className="text-sm text-[#8E8E93]">Apple The Exchange TRX</p><h1 className="text-3xl font-bold text-[#1C1C1E] mt-1">Create account</h1><p className="text-sm text-[#8E8E93] mt-2">Register with WhatsApp confirmation. Your account is created only after you confirm in WhatsApp.</p></div>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium text-[#3A3A3C]">Full name<input required value={name} onChange={e=>setName(e.target.value)} className="mt-1 w-full rounded-xl border border-[#D1D1D6] bg-white px-4 py-3 outline-none focus:border-[#007AFF]" /></label>
        <label className="block text-sm font-medium text-[#3A3A3C]">Phone number<input required type="tel" autoComplete="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+60128894412" className="mt-1 w-full rounded-xl border border-[#D1D1D6] bg-white px-4 py-3 outline-none focus:border-[#007AFF]" /></label>
        <label className="block text-sm font-medium text-[#3A3A3C]">Email (optional)<input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} className="mt-1 w-full rounded-xl border border-[#D1D1D6] bg-white px-4 py-3 outline-none focus:border-[#007AFF]" /></label>
        <label className="block text-sm font-medium text-[#3A3A3C]">Password<input required type="password" autoComplete="new-password" minLength={12} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} className="mt-1 w-full rounded-xl border border-[#D1D1D6] bg-white px-4 py-3 outline-none focus:border-[#007AFF]" /><span className="text-xs text-[#8E8E93]">At least 12 characters.</span></label>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        {whatsappUrl && <div className="rounded-xl bg-[#E8F7EE] p-4 text-sm text-[#1C1C1E] space-y-3">
          <p>Data registrasi tersimpan sementara. Kirim pesan REGISTER ke WhatsApp untuk menerima tombol konfirmasi.</p>
          <a href={whatsappUrl} target="_blank" rel="noreferrer" className="block text-center rounded-full bg-[#25D366] py-3 text-white font-semibold">Buka WhatsApp</a>
        </div>}
        <button disabled={loading} className="w-full rounded-full bg-[#007AFF] py-3.5 text-white font-semibold disabled:opacity-50">{loading ? 'Preparing registration…' : 'Continue with WhatsApp'}</button>
      </form>
      <p className="text-center text-sm text-[#8E8E93]">Already registered? <Link className="text-[#007AFF] font-semibold" to="/login">Sign in</Link></p>
    </div>
  </div>;
}
