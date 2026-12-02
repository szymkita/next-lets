// Materiały za e-mail. Pliki leżą w public/ pod adresem, którego nie ma w kodzie strony: dostaje go dopiero
// osoba, która wysłała formularz (odpowiedź /api/kontakt i mail z linkiem). Źródła zestawu:
// ~/filmy/lets-mapa-czynnosci/zestaw (build_zestaw.py), kopiuje je landing/v7/build7.py.
// Zmiana katalogu = zmiana tutaj i w build7.py (KATALOG). Prefiks = pierwszy człon pola `zrodlo` formularza.
export const POBRANIA = {
  'Mapa czynności · pobranie': {
    nazwa: 'Mapa czynności',
    zip: '/materialy/mapa-czynnosci-7k2p9x/mapa-czynnosci-zestaw.zip',
    xlsx: '/materialy/mapa-czynnosci-7k2p9x/Mapa-czynnosci.xlsx',
    lista: 'mapa-czynnosci',
  },
};

export const STRONA = 'https://www.letsautomate.pl';

export function pobranieDla(zrodlo) {
  const klucz = Object.keys(POBRANIA).find((k) => zrodlo === k || zrodlo.startsWith(k + ' · '));
  return klucz ? POBRANIA[klucz] : null;
}

// Mail z linkiem do osoby, która pobrała zestaw (Resend, ten sam klucz co powiadomienia o zgłoszeniach).
// Wyłącznik: MAIL_POBRANIA=0 w Vercel env. Błąd maila nie psuje zgłoszenia ani pobrania.
export async function wyslijLinkPobrania({ email, imie, p }) {
  const key = process.env.RESEND_API_KEY;
  if (!key || !email || process.env.MAIL_POBRANIA === '0') return;
  const zip = STRONA + p.zip, xlsx = STRONA + p.xlsx, rozmowa = STRONA + '/mapa-czynnosci?z=mail-d0#kontakt';
  const hej = imie ? `Cześć ${imie},` : 'Cześć,';
  const text = [
    hej, '',
    `dziękujemy za pobranie zestawu „${p.nazwa}”. Gdyby pobieranie nie ruszyło, tu są linki:`, '',
    `Cały zestaw (arkusz, skill i instrukcja): ${zip}`,
    `Sam arkusz dla zespołu: ${xlsx}`, '',
    'Jak zacząć: w paczce jest JAK-UZYWAC.md. W skrócie: w poniedziałek wysyłacie zespołowi arkusz i gotową wiadomość,',
    'do czwartku każdy wpisuje swoje czynności, a potem osoba prowadząca załącza arkusze do skilla „Mapa czynności”.', '',
    `Jeśli po mapie nie będzie jasne, od czego zacząć, odpiszcie na tego maila albo umówcie 30 minut: ${rozmowa}`, '',
    "Zespół Let's automate",
  ].join('\n');
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const html = `<div style="font:15px/1.55 Arial,sans-serif;color:#0f1a14;max-width:560px">
<p>${esc(hej)}</p>
<p>dziękujemy za pobranie zestawu „${esc(p.nazwa)}”. Gdyby pobieranie nie ruszyło, tu są linki:</p>
<p><a href="${zip}" style="display:inline-block;padding:11px 18px;border-radius:999px;background:#00CD77;color:#07140d;font-weight:700;text-decoration:none">Pobierz cały zestaw (.zip)</a></p>
<p><a href="${xlsx}" style="color:#0a7a52">Sam arkusz dla zespołu (.xlsx)</a></p>
<p><b>Jak zacząć:</b> w paczce jest JAK-UZYWAC.md. W skrócie: w poniedziałek wysyłacie zespołowi arkusz i gotową wiadomość, do czwartku każdy wpisuje swoje czynności, a potem osoba prowadząca załącza arkusze do skilla „Mapa czynności”.</p>
<p>Jeśli po mapie nie będzie jasne, od czego zacząć, odpiszcie na tego maila albo <a href="${rozmowa}" style="color:#0a7a52">umówcie 30 minut</a>.</p>
<p>Zespół Let's automate</p></div>`;
  try {
    const odp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env.POBRANIA_FROM || (/</.test(process.env.LEAD_FROM || '') ? process.env.LEAD_FROM : `Let's automate <${process.env.LEAD_FROM || 'strona@letsautomate.pl'}>`),
        to: [email],
        reply_to: 'hello@letsautomate.pl',
        subject: `${p.nazwa}: Wasz zestaw`,
        text, html,
      }),
      signal: AbortSignal.timeout(4000),
    });
    if (!odp.ok) console.error('[kontakt] mail z linkiem:', odp.status, (await odp.text()).slice(0, 300));
  } catch (e) {
    console.error('[kontakt] mail z linkiem nie wyszedł:', e && e.message);
  }
}
