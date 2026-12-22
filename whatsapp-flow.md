# Dokumentasi WhatsApp Flows (TRX Register Flow)

Dokumentasi ini disusun berdasarkan panduan resmi **Meta WhatsApp Flows** (Data API `4.0`, Flow JSON `7.3`, Message Version `3`) dan disesuaikan dengan konfigurasi proyek ini (`v23.0`, Supabase Edge Functions).

---

## 1. Prasyarat & Variabel Lingkungan

Pastikan Anda memiliki:
- **Meta App** dengan produk **WhatsApp** aktif.
- **WABA ID** (`<WABA_ID>`), **Phone Number ID** (`<PHONE_NUMBER_ID>`), **Access Token** (`<ACCESS_TOKEN>`), dan **Meta App Secret** (`META_APP_SECRET`).
- **Supabase Project** dengan akses Secrets & Edge Function deploy.

Variabel di proyek ini (lihat `.env.example`):

| Variabel | Lokasi | Keterangan |
|---|---|---|
| `META_WHATSAPP_REGISTER_FLOW_ID` | Backend / Env | Flow ID setelah Flow dibuat / dipublish |
| `META_WHATSAPP_FLOW_ENDPOINT_URI` | Backend / Env | `https://axednjikcambzbkxyqpp.supabase.co/functions/v1/trx-whatsapp-register-flow` |
| `META_WHATSAPP_API_VERSION` | Backend / Env | `v23.0` |
| `META_APP_SECRET` | Supabase Secret | Verifikasi header `X-Hub-Signature-256` |
| `WHATSAPP_FLOW_PRIVATE_KEY` | Supabase Secret | Isi file `private.pem` (RSA 2048-bit) |
| `WHATSAPP_FLOW_PRIVATE_KEY_PASSPHRASE` | Supabase Secret | Opsional, passphrase jika `private.pem` terenkripsi |

---

## 2. Arsitektur & Protokol Keamanan Endpoint

Setiap request `POST` dari Meta ke endpoint Flow menggunakan:

1. **Verifikasi Signature (`X-Hub-Signature-256`)**
   - Hitung HMAC-SHA256 atas **raw body** menggunakan `META_APP_SECRET`.
   - Bandingkan dengan header `X-Hub-Signature-256` (constant-time comparison).
   - Jika tidak cocok → balas **HTTP `432`**.

2. **Dekripsi Request (Hybrid RSA-OAEP + AES-GCM)**
   - Payload JSON berisi `encrypted_aes_key`, `encrypted_flow_data`, dan `initial_vector` (semua Base64).
   - Dekripsi `encrypted_aes_key` memakai private key RSA dengan padding **RSA-OAEP (`SHA-256`)**.
   - Dekripsi `encrypted_flow_data` memakai **AES-GCM** (16 byte terakhir adalah GCM authentication tag) dan `initial_vector`.
   - Jika dekripsi gagal → balas **HTTP `421`**.

3. **Enkripsi Response**
   - Balik setiap bit dari `initial_vector` request (`byte ^ 0xff`).
   - Enkripsi JSON respons memakai AES key yang sama dan IV hasil bit-flip (**AES-GCM**).
   - Encode ciphertext + auth tag ke Base64 dan kembalikan sebagai **plain text** (`Content-Type: text/plain`, HTTP `200`).

4. **Peningkatan Data API `4.0`**
   - Mendukung **Flow JSON `7.2`/`7.3`**, **Data API `3.0`/`4.0`**, dan **Message Version `3`**.
   - Data API `4.0` menambahkan verifikasi signature sisi platform Meta dan dukungan signature `flow_token`.

---

## 3. Step-by-Step Implementasi

### Step 1: Generate Pasangan Kunci RSA 2048-bit

```bash
# 1. Buat private key (terenkripsi passphrase)
openssl genrsa -des3 -out private.pem 2048

# 2. Export public key (format PEM)
openssl rsa -in private.pem -outform PEM -pubout -out public.pem
```

> Simpan `private.pem` hanya di **Supabase Secrets** — jangan commit ke Git atau taruh di frontend.

---

### Step 2: Upload Public Key ke Meta Cloud API

```bash
curl -X POST "https://graph.facebook.com/v23.0/<PHONE_NUMBER_ID>/whatsapp_business_encryption" \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  --data-urlencode "business_public_key@public.pem"
```

Respons sukses:
```json
{
  "success": true
}
```

#### Verifikasi Status Public Key

```bash
curl -X GET "https://graph.facebook.com/v23.0/<PHONE_NUMBER_ID>/whatsapp_business_encryption" \
  -H "Authorization: Bearer <ACCESS_TOKEN>"
```

Pastikan `business_public_key_signature_status` bernilai **`VALID`**:
```json
{
  "data": [
    {
      "business_public_key": "-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----",
      "business_public_key_signature_status": "VALID"
    }
  ]
}
```

> Status **`VALID`** wajib tercapai sebelum Flow dengan endpoint dapat dipublish. Jika bernilai `MISMATCH`, upload ulang `public.pem`.

---

### Step 3: Set Secrets & Deploy Edge Function Endpoint

File implementasi endpoint di repo: `supabase/functions/trx-whatsapp-register-flow/index.ts` (dengan `verify_jwt = false` di `supabase/config.toml`).

```bash
supabase secrets set \
  META_APP_SECRET="<META_APP_SECRET>" \
  WHATSAPP_FLOW_PRIVATE_KEY="$(cat private.pem)" \
  WHATSAPP_FLOW_PRIVATE_KEY_PASSPHRASE="<PASSPHRASE>"

supabase functions deploy trx-whatsapp-register-flow --no-verify-jwt
```

Endpoint menangani action berikut:
- **`ping`** (Health Check) → balas terenkripsi `{ "data": { "status": "active" } }`.
- **`INIT`** → balas terenkripsi `{ "screen": "REGISTER", "data": {} }`.
- **`data_exchange`** (`screen: "REGISTER"`, `action: "register"`, `full_name`) → validasi nama, ambil nomor E.164 dari `flow_token` (mis. `register:+6012...`) atau `data.phone`, simpan/perbarui ke `trx_customers`, lalu balas `{ "screen": "REGISTER_SUCCESS", "data": {} }`.
- **Error notification dari client** → balas `{ "data": { "acknowledged": true } }`.

---

### Step 4: Buat Flow (WhatsApp Manager atau Graph API)

#### Opsi A — Via WhatsApp Manager
1. Buka **WhatsApp Manager → Account Tools → Flows → Create Flow**.
2. Isi nama Flow (contoh: `TRX Register Flow`), pilih kategori (mis. `SIGN_UP`), mode **With Endpoint**.
3. Tempel isi `prompt/whatsapp-register-flow.json` ke editor Flow JSON, lalu klik **Save**.
4. Pada pengaturan **Endpoint**, isi:
   ```text
   https://axednjikcambzbkxyqpp.supabase.co/functions/v1/trx-whatsapp-register-flow
   ```
5. Jalankan **Run Health Check** (harus lulus `ping`).

#### Opsi B — Via Graph API
```bash
curl -X POST "https://graph.facebook.com/v23.0/<WABA_ID>/flows" \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "TRX Register Flow",
    "categories": ["SIGN_UP"],
    "endpoint_uri": "https://axednjikcambzbkxyqpp.supabase.co/functions/v1/trx-whatsapp-register-flow"
  }'
```

Upload file Flow JSON (`prompt/whatsapp-register-flow.json`) ke `<FLOW_ID>`:
```bash
curl -X POST "https://graph.facebook.com/v23.0/<FLOW_ID>/assets" \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -F "name=flow.json" \
  -F "asset_type=FLOW_JSON" \
  -F "file=@prompt/whatsapp-register-flow.json;type=application/json"
```

---

### Step 5: Schema Flow JSON (`prompt/whatsapp-register-flow.json`)

```json
{
  "version": "7.3",
  "data_api_version": "4.0",
  "routing_model": {
    "REGISTER": ["REGISTER_SUCCESS"],
    "REGISTER_SUCCESS": []
  },
  "screens": [
    {
      "id": "REGISTER",
      "title": "Daftar Akun",
      "layout": {
        "type": "SingleColumnLayout",
        "children": [
          { "type": "TextHeading", "text": "Buat akun pelanggan" },
          { "type": "TextBody", "text": "Masukkan nama Anda untuk menyelesaikan registrasi." },
          {
            "type": "Form",
            "name": "register_form",
            "children": [
              {
                "type": "TextInput",
                "name": "full_name",
                "label": "Nama lengkap",
                "input-type": "text",
                "required": true
              },
              {
                "type": "Footer",
                "label": "Simpan",
                "on-click-action": {
                  "name": "data_exchange",
                  "payload": {
                    "action": "register",
                    "full_name": "${form.full_name}"
                  }
                }
              }
            ]
          }
        ]
      }
    },
    {
      "id": "REGISTER_SUCCESS",
      "title": "Registrasi Berhasil",
      "terminal": true,
      "success": true,
      "layout": {
        "type": "SingleColumnLayout",
        "children": [
          { "type": "TextHeading", "text": "Akun berhasil dibuat" },
          { "type": "TextBody", "text": "Registrasi Anda telah dikonfirmasi. Silakan kembali ke website." },
          {
            "type": "Footer",
            "label": "Selesai",
            "on-click-action": {
              "name": "complete",
              "payload": {}
            }
          }
        ]
      }
    }
  ]
}
```

---

### Step 6: Publish Flow

Pastikan tidak ada validation error dan health check sukses, lalu publish:

```bash
curl -X POST "https://graph.facebook.com/v23.0/<FLOW_ID>/publish" \
  -H "Authorization: Bearer <ACCESS_TOKEN>"
```

> Setelah berstatus `PUBLISHED`, Flow JSON tidak dapat diedit langsung — perubahan berikutnya harus melalui clone / Flow versi baru.

Simpan Flow ID ke konfigurasi backend:
```env
META_WHATSAPP_REGISTER_FLOW_ID="<FLOW_ID>"
```

---

### Step 7: Mengirim Pesan Interactive Flow

Dalam jendela customer service 24 jam, kirim pesan Flow (`mode`: `"draft"` untuk uji coba, `"published"` untuk produksi):

```bash
curl -X POST "https://graph.facebook.com/v23.0/<PHONE_NUMBER_ID>/messages" \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "messaging_product": "whatsapp",
    "to": "<NOMOR_TUJUAN_E164>",
    "type": "interactive",
    "interactive": {
      "type": "flow",
      "header": { "type": "text", "text": "Apple The Exchange TRX" },
      "body": { "text": "Klik tombol di bawah untuk melengkapi registrasi akun Anda." },
      "footer": { "text": "Proses cepat & aman" },
      "action": {
        "name": "flow",
        "parameters": {
          "flow_message_version": "3",
          "flow_action": "navigate",
          "flow_token": "register:+<NOMOR_TUJUAN_E164>",
          "flow_id": "<FLOW_ID>",
          "mode": "published",
          "flow_action_payload": {
            "screen": "REGISTER"
          }
        }
      }
    }
  }'
```

---

### Step 8: Menangani Webhook Completion (`nfm_reply`)

Saat pengguna menekan **Selesai** pada screen `REGISTER_SUCCESS`, Meta mengirim webhook:

```json
{
  "object": "whatsapp_business_account",
  "entry": [
    {
      "changes": [
        {
          "value": {
            "messaging_product": "whatsapp",
            "messages": [
              {
                "from": "60128894412",
                "type": "interactive",
                "interactive": {
                  "type": "nfm_reply",
                  "nfm_reply": {
                    "response_json": "{\"flow_token\":\"register:+60128894412\"}",
                    "body": "Sent",
                    "name": "flow"
                  }
                }
              }
            ]
          }
        }
      ]
    }
  ]
}
```

Parse `message.interactive.nfm_reply.response_json` menggunakan `JSON.parse()` jika webhook Anda perlu melakukan tindak lanjut setelah Flow ditutup (mis. mengirim tautan login balik ke aplikasi).

---

## 4. Troubleshooting & Error Code Resmi Meta

| HTTP / Error | Penyebab | Solusi |
|---|---|---|
| **HTTP `421`** | Endpoint gagal mendekripsi payload (RSA-OAEP / AES-GCM). | Pastikan `private.pem` & passphrase cocok dengan `public.pem` yang di-upload dan status key `VALID`. |
| **HTTP `432`** | Signature `X-Hub-Signature-256` tidak valid. | Periksa `META_APP_SECRET` dan pastikan HMAC dihitung atas **raw request body** sebelum di-parse JSON. |
| **HTTP `427`** | `flow_token` sudah kedaluwarsa / tidak berlaku. | Tombol CTA otomatis dinonaktifkan; minta pengguna memulai Flow baru. |
| **HTTP `400` / `139002`** | Error validasi Flow JSON atau `data_api_version` tidak didukung. | Gunakan `version: "7.3"` dan `data_api_version: "4.0"` serta validasi ulang JSON. |
| **"Response body is not Base64 encoded"** | Response dibungkus JSON alih-alih plain text Base64. | Kembalikan string Base64 langsung dengan header `Content-Type: text/plain`. |
| **Health check gagal / Flow throttled** | Endpoint lambat (>1–10 detik) atau salah membalas `ping`. | Pastikan `action === "ping"` mengembalikan `{ "data": { "status": "active" } }` terenkripsi dengan HTTP `200`. |

---

## 5. Referensi Resmi Meta

- Implementing Your Flow Endpoint: `https://developers.facebook.com/documentation/business-messaging/whatsapp/flows/guides/implementingyourflowendpoint`
- Upload Public Key (`whatsapp_business_encryption`): `https://developers.facebook.com/documentation/business-messaging/whatsapp/flows/guides/implementingyourflowendpoint#upload_public_key`
- WhatsApp Flows Changelog (`version` & `data_api_version`): `https://developers.facebook.com/docs/whatsapp/flows/changelogs`
