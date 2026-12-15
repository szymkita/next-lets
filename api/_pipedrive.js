// Wspólne kroki dodawania leadów Let's Automate do Pipedrive (od 10.12.2026).
// Używają ich: api/kontakt.js (formularze na stronie, od razu) i api/_meta-leady.js
// (formularze natywne Meta, co 15 minut). Plik z podkreślnikiem nie jest osobną funkcją.
//
// Zasady (Szymon, 10.12.2026):
//   - szansa ze strony (www) w lejku Sales-2026 (14), etap „Nowe zapytanie” (109);
//     szansa z formularzy Meta w lejku Marketing-Meta (17), etap „Nowy lead” (133) — od 15.12.2026 (Szymon);
//     właściciel zawsze Piotr;
//   - duble po mailu i telefonie: osoba z otwartą szansą z ostatnich 30 dni → nie ma nowej
//     szansy, jest PRZYPIĘTA notatka „⚠️ Zgłosił się ponownie” i dopisek „+ www” / „+ Meta”
//     w tytule; osoba bez takiej szansy → nowa szansa pod tą osobą; inaczej nowa osoba;
//   - osoby z POMIN_OSOBY nigdy nie dostają niczego (2512 = „Hurtownia Kaja”, fałszywy lead);
//   - zadanie „Zadzwoń” dla Piotra przy PIPEDRIVE_ZADANIE=1 (na produkcji włączone 10.12.2026, Szymon); termin dziś, po 17:00 i w weekend najbliższy dzień roboczy.
// Token: PIPEDRIVE_TOKEN (Vercel env). Do CRM idą tylko leady Let's — nigdy Tower ani Appto.

const PD = 'https://api.pipedrive.com/v1/';
export const PIOTR = 25275410;
export const LEJEK = 14;
export const ETAP = 109;
export const LEJEK_META = 17;
export const ETAP_META = 133;
export const POMIN_OSOBY = new Set([2512]);
const DNI_OTWARTEJ = 30;

export const maToken = () => !!process.env.PIPEDRIVE_TOKEN;

const czekaj = (ms) => new Promise((r) => setTimeout(r, ms));

export async function pd(sciezka, { method = 'GET', body, limitMs = 5000 } = {}) {
  for (let proba = 0; ; proba++) {
    const odp = await fetch(PD + sciezka, {
      method,
      headers: { 'x-api-token': process.env.PIPEDRIVE_TOKEN, 'Content-Type': 'application/json', Accept: 'application/json' },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(limitMs),
    });
    if (odp.status === 429 && proba < 2) { await czekaj(1500 * (proba + 1)); continue; }
    const j = await odp.json().catch(() => null);
    if (!odp.ok || !j || j.success === false) {
      throw new Error(`Pipedrive ${method} ${sciezka.split('?')[0]}: ${odp.status} ${String((j && (j.error || j.error_info)) || '').slice(0, 200)}`);
    }
    return j;
  }
}

export const esc = (v) => String(v == null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function czasPL(d = new Date()) {
  const f = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const c = Object.fromEntries(f.formatToParts(d).map((p) => [p.type, p.value]));
  return `${c.day}.${c.month}.${c.year}, ${c.hour}:${c.minute}`;
}

const cyfry9 = (t) => String(t || '').replace(/\D/g, '').slice(-9);

// Imię z maila, gdy formularz go nie zbiera: jan.kowalski@ → „Jan Kowalski”,
// biuro@firma.pl → „Biuro (firma.pl)”.
const OGOLNE = /^(biuro|kontakt|info|office|hello|hi|sekretariat|firma|sklep|admin|zamowienia|zamówienia|handel|sprzedaz|sales|recepcja|mail|poczta|ksiegowosc|zarzad|dyrekcja|marketing|it)$/;
export function imieZMaila(email, telefon) {
  if (!email) return telefon ? `Kontakt z www (tel. …${cyfry9(telefon).slice(-3)})` : 'Kontakt z www';
  const [lok, dom] = email.toLowerCase().split('@');
  const czesci = lok.split(/[._\-+]+/).map((s) => s.replace(/\d+/g, '')).filter((s) => s.length > 0);
  const wielka = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  if (!czesci.length || OGOLNE.test(czesci[0])) return `${wielka(czesci[0] || lok)} (${dom})`;
  return czesci.slice(0, 2).map(wielka).join(' ');
}

// Osoby w Pipedrive z tym samym mailem albo numerem (ostatnie 9 cyfr). Dwa wyszukiwania
// na kanał (/persons/search i /itemSearch), wynik zawsze sprawdzony na danych osoby.
export async function znajdzOsoby(email, telefon) {
  const zapytania = [];
  const mail = String(email || '').trim().toLowerCase();
  const tel = cyfry9(telefon);
  const q = (o) => new URLSearchParams(o).toString();
  if (mail.length >= 5) {
    zapytania.push(pd(`persons/search?${q({ term: mail, fields: 'email', exact_match: 'true', limit: '20' })}`));
    zapytania.push(pd(`itemSearch?${q({ term: mail, item_types: 'person', fields: 'email', limit: '20' })}`));
  }
  if (tel.length === 9) {
    zapytania.push(pd(`persons/search?${q({ term: tel, fields: 'phone', limit: '20' })}`));
    zapytania.push(pd(`itemSearch?${q({ term: tel, item_types: 'person', fields: 'phone', limit: '20' })}`));
  }
  const wyniki = await Promise.all(zapytania);
  const ids = new Set();
  for (const w of wyniki) {
    for (const { item } of (w.data && w.data.items) || []) {
      const maile = (item.emails || []).map((e) => String(e).toLowerCase());
      const tele = (item.phones || []).map(cyfry9);
      if ((mail && maile.includes(mail)) || (tel.length === 9 && tele.includes(tel))) ids.add(item.id);
    }
  }
  return [...ids].sort((a, b) => a - b);
}

// Najnowsza otwarta szansa (dodana w ostatnich 30 dniach) którejś z osób.
export async function otwartaSzansa(osoby) {
  const granica = Date.now() - DNI_OTWARTEJ * 864e5;
  let najnowsza = null;
  for (const id of osoby) {
    const j = await pd(`persons/${id}/deals?status=open&limit=50`);
    for (const d of j.data || []) {
      const dodana = Date.parse(String(d.add_time).replace(' ', 'T') + 'Z');
      if (dodana >= granica && (!najnowsza || dodana > najnowsza.dodana)) najnowsza = { id: d.id, tytul: d.title, osoba: id, dodana };
    }
  }
  return najnowsza;
}

async function zadanie(deal, osoba) {
  if (process.env.PIPEDRIVE_ZADANIE !== '1') return;
  // Termin: dziś; lead po 17:00 albo w weekend → najbliższy dzień roboczy.
  const teraz = new Date();
  const czesci = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(teraz).map((x) => [x.type, x.value]));
  const d = new Date(Date.UTC(+czesci.year, +czesci.month - 1, +czesci.day));
  if (+czesci.hour >= 17) d.setUTCDate(d.getUTCDate() + 1);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
  const termin = d.toISOString().slice(0, 10);
  await pd('activities', { method: 'POST', body: { subject: 'Zadzwoń do nowego leada', type: 'call', due_date: termin, user_id: PIOTR, deal_id: deal, person_id: osoba } });
}

// Decyzja bez zapisu: co zrobić z leadem (używa też próba Meta).
export async function plan({ email, telefon }) {
  const osoby = await znajdzOsoby(email, telefon);
  const zakazana = osoby.find((id) => POMIN_OSOBY.has(id));
  if (zakazana) return { akcja: 'pomin', osoby, powod: `osoba ${zakazana} na liście pominiętych` };
  if (!osoby.length) return { akcja: 'nowa-osoba', osoby };
  const szansa = await otwartaSzansa(osoby);
  if (szansa) return { akcja: 'ponownie', osoby, szansa };
  return { akcja: 'nowa-szansa', osoby };
}

// Zapis według planu. kanal: 'www' | 'Meta'. Zwraca { akcja, deal, person }.
export async function zapisz(p, { kanal, imie, email, telefon, tytul, notatka, notatkaPrzypieta, notatkaPonownie }) {
  if (p.akcja === 'pomin') return { akcja: 'pomin' };
  if (p.akcja === 'ponownie') {
    const { szansa } = p;
    await pd('notes', { method: 'POST', body: { content: notatkaPonownie, deal_id: szansa.id, person_id: szansa.osoba, pinned_to_deal_flag: 1 } });
    const t = String(szansa.tytul || '');
    const juz = kanal === 'www' ? /(\+ www|· www:)/.test(t) : /(\+ Meta|· Meta:)/.test(t);
    if (!juz) await pd(`deals/${szansa.id}`, { method: 'PUT', body: { title: `${t} + ${kanal}`.slice(0, 255) } });
    return { akcja: 'ponownie', deal: szansa.id, person: szansa.osoba };
  }
  let osoba = p.osoby[0];
  if (p.akcja === 'nowa-osoba') {
    const j = await pd('persons', { method: 'POST', body: {
      name: imie,
      email: email ? [{ value: email, primary: true }] : [],
      phone: telefon ? [{ value: telefon, primary: true }] : [],
      owner_id: PIOTR,
      visible_to: '3',
    } });
    osoba = j.data.id;
  }
  const d = await pd('deals', { method: 'POST', body: {
    title: tytul.slice(0, 255), person_id: osoba, user_id: PIOTR, pipeline_id: kanal === 'Meta' ? LEJEK_META : LEJEK, stage_id: kanal === 'Meta' ? ETAP_META : ETAP, visible_to: '3', currency: 'PLN',
  } });
  await pd('notes', { method: 'POST', body: { content: notatka, deal_id: d.data.id, person_id: osoba, ...(notatkaPrzypieta ? { pinned_to_deal_flag: 1 } : {}) } });
  await zadanie(d.data.id, osoba).catch((e) => console.error('[pipedrive] zadanie Zadzwoń nie wyszło:', e.message));
  return { akcja: p.akcja, deal: d.data.id, person: osoba };
}
