// Leady z formularzy natywnych Meta (Let's Automate) → Pipedrive. Logika jak
// ~/dane-lets/meta-leady/import_nowe.py, uruchamiana co 15 minut (6–23 czasu PL) przez
// Vercel Schedules (api/meta-leady.js) i ręcznie w trybie próby (api/meta-leady-proba.js).
//
//   - tylko formularze z FORMY (biała lista Let's), nigdy Tower ani Appto;
//   - leady z ostatnich 2 dni, bez już przetworzonych: START (stan przed automatem),
//     Blob meta-leady/przetworzone.json i „ID leada w Meta: …” z ostatnich notatek Pipedrive;
//   - duble po mailu i telefonie jak na stronie (api/_pipedrive.js);
//   - formularze strony Let's spoza listy tylko w logu i w wyniku (nic nie dodają).
// Token: META_LEADY_PAGE_TOKEN — token strony Let's (101027309188684) od użytkownika
// systemowego, bezterminowy; czyta tylko tę stronę.
import { put, get } from '@vercel/blob';
import * as P from './_pipedrive.js';
import { START } from './_meta-leady-start.js';

const STRONA = '101027309188684';
const GRAPH = 'https://graph.facebook.com/v27.0/';
const OKNO_DNI = 2;
const PLIK = 'meta-leady/przetworzone.json';

export const FORMY = {
  '1706604277835733': 'AI w ERP',
  '1159369670133975': 'AI w ERP (formularz v2)',
  '2111608902818588': 'Przegląd aplikacji z AI (Guided Coding)',
  '1928705611634013': 'Przegląd aplikacji z AI (Guided Coding)',
  '1778581346560380': 'Szkolenia AI',
  '2356878111762763': 'Szkolenia AI',
  '1149960750946495': 'Marża (banknot)',
  '1890259548640476': 'Diagnoza AI (ej/aj)',
  '3084827741863318': 'Diagnoza AI (ej/aj)',
  '3790518284431859': 'Diagnoza AI (Zagubiony)',
  '2044453669559325': 'Planowanie produkcji z AI',
  '1139333418878265': 'Planowanie produkcji z AI (v2)',
  '1493127139638140': 'Planowanie produkcji z AI (v3)',
  '1725112765797284': 'Planowanie produkcji z AI (v4)',
  '1634099247912715': 'Planowanie produkcji z AI (v5)',
  '1925882905448908': 'Planowanie produkcji z AI (v5.1)',
};
// Formularze Tower (inna strona): nigdy do Pipedrive (Szymon 5.12). Straż na wypadek dopisania do FORMY.
const NIGDY = new Set(['1654807033328627', '995774033172038', '1138147685738387', '1607119364518794']);
// Fałszywe zgłoszenia rozpoznawane po treści (Szymon 9.12).
const FALSZYWE = /hurtownia\s+kaja/i;

async function mg(sciezka, parametry = {}) {
  const odp = await fetch(`${GRAPH}${sciezka}?${new URLSearchParams(parametry)}`, {
    headers: { Authorization: `Bearer ${process.env.META_LEADY_PAGE_TOKEN}` },
    signal: AbortSignal.timeout(10000),
  });
  const j = await odp.json().catch(() => null);
  if (!odp.ok || !j || j.error) throw new Error(`Meta ${sciezka.split('?')[0]}: ${odp.status} ${String(j && j.error && j.error.message || '').slice(0, 200)}`);
  return j;
}

async function czytajPrzetworzone() {
  try {
    const r = await get(PLIK, { access: 'private', useCache: false });
    if (!r || r.statusCode !== 200) return { leady: {} };
    return JSON.parse(await new Response(r.stream).text());
  } catch (e) {
    if (/not.?found|404/i.test(String(e && (e.name + e.message)))) return { leady: {} };
    throw e;
  }
}

async function zapiszPrzetworzone(stan) {
  stan.aktualizacja = new Date().toISOString();
  await put(PLIK, JSON.stringify(stan, null, 1), { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' });
}

// Lead IDs z ostatnich notatek w Pipedrive (ręczny import_nowe.py też je tak zapisuje).
async function idZNotatek() {
  const j = await P.pd('notes?start=0&limit=300&sort=add_time%20DESC', { limitMs: 10000 });
  const ids = new Set();
  for (const n of j.data || []) for (const m of String(n.content || '').matchAll(/ID leada w Meta: (\d+)/g)) ids.add(m[1]);
  return ids;
}

const pole = (l, ...nazwy) => {
  for (const x of l.field_data || []) if (nazwy.includes(x.name)) return (x.values || [])[0] || '';
  return '';
};

function notatkaMeta(l) {
  const ig = l.platform === 'ig' ? 'Instagram' : 'Facebook';
  const gora = l.ad_id
    ? `<b>Kampania:</b> ${P.esc(l.campaign_name || '—')}<br><b>Grupa odbiorców:</b> ${P.esc(l.adset_name || '—')}<br><b>Reklama:</b> ${P.esc(l.ad_name || '—')}<br><b>Formularz:</b> ${P.esc(l._formularz)}<br><b>Gdzie zobaczył reklamę:</b> ${ig}<br><b>Kreacja:</b> <a href="https://lets-kreacje.vercel.app/#r-${P.esc(l.ad_id)}">lets-kreacje.vercel.app/#r-${P.esc(l.ad_id)}</a>`
    : `<b>Formularz:</b> ${P.esc(l._formularz)}<br><b>Źródło:</b> ${l.is_organic ? 'organiczne (bez reklamy)' : 'brak danych o reklamie'}`;
  let odp = '';
  for (const x of l.field_data || []) {
    const [etykieta, opcje] = l._pytania[x.name] || [x.name, {}];
    let v = (x.values || []).map((w) => opcje[w] || w).join(', ');
    v = x.name === 'email' ? `<a href="mailto:${P.esc(v)}">${P.esc(v)}</a>` : P.esc(v);
    odp += `<li>${P.esc(etykieta)}: ${v}</li>`;
  }
  return { gora, odp };
}

// proba=true: tylko odczyt, wynik bez danych osobowych (id leadów, szans i osób).
export async function przetworz({ proba }) {
  if (!process.env.META_LEADY_PAGE_TOKEN || !P.maToken()) throw new Error('brak META_LEADY_PAGE_TOKEN albo PIPEDRIVE_TOKEN');
  const od = Math.floor(Date.now() / 1000) - OKNO_DNI * 86400;
  const filtr = JSON.stringify([{ field: 'time_created', operator: 'GREATER_THAN', value: od }]);
  const pola = 'id,created_time,ad_id,ad_name,adset_name,campaign_name,campaign_id,platform,is_organic,field_data';

  const [stan, zNotatek, wszystkieFormy] = await Promise.all([
    czytajPrzetworzone(),
    idZNotatek(),
    mg(`${STRONA}/leadgen_forms`, { fields: 'id,name,status', limit: '200' }),
  ]);
  stan.leady = stan.leady || {};
  const znane = (id) => START.has(id) || id in stan.leady || zNotatek.has(id);

  const nazwy = Object.fromEntries((wszystkieFormy.data || []).map((f) => [f.id, f.name]));
  const doSprawdzenia = Object.keys(FORMY).filter((f) => !NIGDY.has(f));
  const spoza = (wszystkieFormy.data || []).filter((f) => !(f.id in FORMY) && !NIGDY.has(f.id) && f.status === 'ACTIVE');

  const leady = [];
  await Promise.all(doSprawdzenia.map(async (f) => {
    const j = await mg(`${f}/leads`, { fields: pola, filtering: filtr, limit: '100' });
    for (const l of j.data || []) leady.push({ ...l, _forma: f, _etykieta: FORMY[f], _formularz: nazwy[f] || FORMY[f] });
  }));
  const formularzeSpozaListy = [];
  await Promise.all(spoza.map(async (f) => {
    const j = await mg(`${f.id}/leads`, { fields: 'id', filtering: filtr, limit: '100' });
    if ((j.data || []).length) formularzeSpozaListy.push({ formularz: f.id, nazwa: f.name, leady: j.data.map((l) => l.id) });
  }));
  if (formularzeSpozaListy.length) console.warn('[meta-leady] leady w formularzach spoza listy (nie dodane):', JSON.stringify(formularzeSpozaListy));

  leady.sort((a, b) => Date.parse(a.created_time) - Date.parse(b.created_time));
  const nowe = leady.filter((l) => !znane(l.id));
  const pytania = {};
  const wynik = [];
  let zmiana = false;

  for (const l of nowe) {
    const wpis = { lead: l.id, formularz: l._etykieta, wpadlo: P.czasPL(new Date(l.created_time)) };
    try {
      if ((l.field_data || []).some((x) => (x.values || []).some((v) => FALSZYWE.test(v)))) {
        wpis.akcja = 'pomin'; wpis.powod = 'fałszywy lead (lista)';
      } else {
        const imie = pole(l, 'full_name', 'imię_i_nazwisko', 'first_name');
        const email = pole(l, 'email', 'work_email');
        const telefon = pole(l, 'phone_number', 'work_phone_number');
        const plan = await P.plan({ email, telefon });
        // Ten sam lead już w notatkach znalezionej osoby (np. ręczny import) → tylko odnotuj.
        for (const os of plan.osoby) {
          const n = await P.pd(`notes?person_id=${os}&limit=200`);
          if ((n.data || []).some((x) => String(x.content || '').includes(`ID leada w Meta: ${l.id}`))) { plan.akcja = 'juz-w-crm'; plan.osoba = os; break; }
        }
        wpis.akcja = plan.akcja;
        if (plan.powod) wpis.powod = plan.powod;
        if (plan.osoby.length) wpis.osoby = plan.osoby;
        if (plan.szansa) wpis.szansa = plan.szansa.id;
        if (!proba && !['pomin', 'juz-w-crm'].includes(plan.akcja)) {
          if (!pytania[l._forma]) {
            const q = await mg(l._forma, { fields: 'questions' });
            pytania[l._forma] = Object.fromEntries((q.questions || []).map((x) => [x.key, [x.label || x.key, Object.fromEntries((x.options || []).map((o) => [o.key, o.value]))]]));
          }
          l._pytania = pytania[l._forma];
          const { gora, odp } = notatkaMeta(l);
          const stopka = `<i>ID leada w Meta: ${l.id}</i>`;
          const kto = imie || P.imieZMaila(email, telefon);
          const zapis = await P.zapisz(plan, {
            kanal: 'Meta', imie: kto, email, telefon,
            tytul: `${kto} · Meta: ${l._etykieta}`,
            notatka: `<b>Lead z reklamy Meta (formularz natywny)</b><br><b>Wpadło:</b> ${wpis.wpadlo} (czasu polskiego)<br>${gora}<br><br><b>Odpowiedzi z formularza:</b><ul>${odp}</ul>${stopka}`,
            notatkaPonownie: `<b>⚠️ Zgłosił się ponownie</b><br><b>Meta</b>, formularz ${P.esc(l._etykieta)}, ${wpis.wpadlo} (czasu polskiego)<br>${gora}<br><br><b>Odpowiedzi z formularza:</b><ul>${odp}</ul>${stopka}`,
          });
          wpis.szansa = zapis.deal; wpis.osoba = zapis.person;
        }
      }
      if (!proba) { stan.leady[l.id] = { ...wpis, kiedy: new Date().toISOString() }; delete stan.leady[l.id].osoby; zmiana = true; }
    } catch (e) {
      wpis.akcja = 'blad'; wpis.blad = e.message;
      console.error('[meta-leady] lead', l.id, 'nie wyszedł:', e.message);
    }
    wynik.push(wpis);
  }
  if (zmiana) await zapiszPrzetworzone(stan);

  const podsumowanie = {
    proba: !!proba,
    okno_od: new Date(od * 1000).toISOString(),
    formularze: doSprawdzenia.length,
    leady_w_oknie: leady.length,
    juz_przetworzone: leady.length - nowe.length,
    nowe: wynik,
    formularze_spoza_listy: formularzeSpozaListy,
  };
  console.log('[meta-leady]', JSON.stringify(podsumowanie));
  return podsumowanie;
}
