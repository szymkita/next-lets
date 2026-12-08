// Wspólne zachowanie formularzy strony przy odrzuconej wysyłce (9.12.2026).
//
// Każdy formularz sam sprawdza swoje pola (novalidate). Ten moduł dokłada to, czego
// brakowało, a przez co ludzie klikali „Wyślij” i nie wiedzieli, dlaczego nic się nie stało:
//   · tekst przy niezaznaczonej zgodzie (wcześniej tylko czerwona obwódka kwadracika),
//   · zbiorczy komunikat przy przycisku: co jeszcze trzeba uzupełnić,
//   · przewinięcie do pierwszego złego pola i fokus; na telefonie pole z komunikatem
//     zostaje nad klawiaturą (visualViewport),
//   · reakcję na autouzupełnianie: zdarzenie change i animationstart z :-webkit-autofill
//     (Chrome i Safari wpisują wartość bez zdarzenia input). Walidacja i tak czyta
//     wartość z pola w chwili wysyłki, nie ze stanu zapisanego wcześniej.
// Komunikaty mają atrybut data-la-komunikat: public/staty.js zapisuje w formularz_odrzucony
// tylko to, czy komunikat był widoczny. Treść pól nie wychodzi poza przeglądarkę.

export const ZGODA_TEKST = 'Zaznaczcie zgodę, żebyśmy mogli odpowiedzieć.';

const NAZWY: Record<string, string> = {
  email: 'e\u2011mail', // twardy łącznik: „e-” nie zostaje sam na końcu linii
  telefon: 'telefon',
  wiadomosc: 'opis sprawy',
  kontakt: 'telefon albo e-mail',
};

let stylDodany = false;
function dodajStyl() {
  if (stylDodany) return;
  stylDodany = true;
  const s = document.createElement('style');
  s.textContent = [
    '@keyframes la-autofill{from{opacity:1}to{opacity:1}}',
    'input:-webkit-autofill{animation:la-autofill 1ms}',
    '.la-f-msg{margin:8px 0 0;font-size:13px;line-height:1.45;font-weight:600;color:#b8432f}',
    '.la-f-msg.la-ciemny{color:#ffb3a2}',
    '.la-f-zb{margin:12px 0 0;padding:11px 14px;border-radius:12px;background:#fdf1ee;color:#7a2c1e;font-size:13.5px;line-height:1.5;font-weight:600;text-align:left}',
    '.la-f-zb.la-ciemny{background:rgba(255,138,112,0.14);color:#ffd2c7}',
    '.la-f-msg[hidden],.la-f-zb[hidden]{display:none}',
  ].join('\n');
  document.head.appendChild(s);
}

// Jasny tekst w formularzu = ciemne tło, wtedy komunikat w jaśniejszym kolorze.
function ciemne(el: Element) {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(getComputedStyle(el).color);
  if (!m) return false;
  return (0.2126 * +m[1] + 0.7152 * +m[2] + 0.0722 * +m[3]) / 255 > 0.6;
}

let licznik = 0;
function noweId(baza: string) { return `${baza || 'la-f'}-msg-${++licznik}`; }

/** Tekst pod wierszem zgody. `zla` = zgoda niezaznaczona przy próbie wysłania. */
export function zgodaKomunikat(zgoda: HTMLInputElement, wiersz: HTMLElement, zla: boolean, tekst = ZGODA_TEKST) {
  dodajStyl();
  let m = wiersz.nextElementSibling as HTMLElement | null;
  if (!m || !m.hasAttribute('data-la-zgoda-msg')) {
    if (!zla) { zgoda.removeAttribute('aria-invalid'); return; }
    m = document.createElement('p');
    m.className = 'la-f-msg' + (ciemne(wiersz) ? ' la-ciemny' : '');
    m.id = noweId(zgoda.id);
    m.setAttribute('data-la-zgoda-msg', '');
    m.setAttribute('data-la-komunikat', '');
    m.setAttribute('aria-live', 'polite');
    wiersz.after(m);
    zgoda.setAttribute('aria-describedby', `${zgoda.getAttribute('aria-describedby') || ''} ${m.id}`.trim());
  }
  m.textContent = zla ? tekst : '';
  m.hidden = !zla;
  if (zla) zgoda.setAttribute('aria-invalid', 'true');
  else zgoda.removeAttribute('aria-invalid');
}

function zleWFormularzu(form: HTMLFormElement) {
  const brak: string[] = [], zle: string[] = [];
  let zgoda = false;
  form.querySelectorAll<HTMLInputElement>('[aria-invalid="true"]').forEach((el) => {
    if (el.type === 'checkbox') { zgoda = true; return; }
    const n = NAZWY[el.name] || '';
    const cel = (el.value || '').trim() ? zle : brak;
    if (n && brak.indexOf(n) < 0 && zle.indexOf(n) < 0) cel.push(n);
  });
  return { brak, zle, zgoda };
}

/**
 * Zbiorczy komunikat tuż pod przyciskiem. Treść bierze ze stanu pól (aria-invalid),
 * więc po poprawieniu pola sam się aktualizuje, a po poprawieniu wszystkich znika.
 * Zwraca true, gdy komunikat jest widoczny.
 */
export function zbiorczy(form: HTMLFormElement, przycisk: HTMLElement) {
  dodajStyl();
  const { brak, zle, zgoda } = zleWFormularzu(form);
  let m = form.querySelector<HTMLElement>('[data-la-zbiorczy]');
  if (!brak.length && !zle.length && !zgoda) {
    if (m) { m.hidden = true; m.textContent = ''; }
    return false;
  }
  if (!m) {
    m = document.createElement('p');
    m.className = 'la-f-zb' + (ciemne(przycisk.parentElement || form) ? ' la-ciemny' : '');
    m.setAttribute('data-la-zbiorczy', '');
    m.setAttribute('data-la-komunikat', '');
    m.setAttribute('role', 'alert');
    przycisk.after(m);
  }
  const czesci = ['Zgłoszenie jeszcze nie poszło.'];
  if (brak.length) czesci.push(`Uzupełnijcie: ${brak.join(', ')}.`);
  if (zle.length) czesci.push(`Poprawcie: ${zle.join(', ')}.`);
  if (zgoda) czesci.push(brak.length || zle.length ? 'Zaznaczcie też zgodę na kontakt.' : 'Zaznaczcie zgodę na kontakt powyżej.');
  const t = czesci.join(' ');
  m.textContent = t;
  m.hidden = false;
  return true;
}

/** Ukrywa zbiorczy komunikat (np. tuż przed wysłaniem). */
export function schowajZbiorczy(form: HTMLFormElement) {
  const m = form.querySelector<HTMLElement>('[data-la-zbiorczy]');
  if (m) { m.hidden = true; m.textContent = ''; }
}

function obszarPola(el: HTMLElement): HTMLElement {
  if (el instanceof HTMLInputElement && el.type === 'checkbox') {
    const wiersz = el.closest('label') as HTMLElement | null;
    return (el.closest('.kt-pole, [data-la-pole]') as HTMLElement | null) || wiersz || el;
  }
  return (el.closest('.kt-pole, .pp-pole, .gc-field, [data-la-pole]') as HTMLElement | null) || el;
}
function dolObszaru(obszar: HTMLElement) {
  let dol = obszar.getBoundingClientRect().bottom;
  const nast = obszar.nextElementSibling as HTMLElement | null;
  if (nast && nast.hasAttribute('data-la-zgoda-msg') && !nast.hidden) dol = nast.getBoundingClientRect().bottom;
  return dol;
}

/**
 * Pokazuje pierwsze złe pole: przewija je do widoku (poniżej przyklejonego menu),
 * ustawia w nim fokus, a gdy na telefonie wysunie się klawiatura, dosuwa pole
 * z komunikatem nad nią.
 */
export function pokazPole(el: HTMLElement) {
  const obszar = obszarPola(el);
  const redukcja = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const okno = el.closest('dialog') as HTMLElement | null;
  const vv = window.visualViewport;
  const wys = vv ? vv.height : window.innerHeight;
  const r = obszar.getBoundingClientRect();
  const gora = okno ? 12 : 84; // przyklejone menu strony
  const waskiEkran = window.innerWidth < 700;
  // Na telefonie pole w dolnej połowie ekranu też przesuwamy w górę: zasłoniłaby je klawiatura.
  const nizko = waskiEkran && !okno && !(el instanceof HTMLInputElement && el.type === 'checkbox') && r.top > wys * 0.45;
  if (r.top < gora || dolObszaru(obszar) > wys - 16 || nizko) {
    if (okno) obszar.scrollIntoView({ block: 'center', behavior: redukcja ? 'auto' : 'smooth' });
    else {
      // Na wąskim ekranie pole ląduje tuż pod menu: wysunięta klawiatura zasłoni dolną połowę
      // ekranu, więc pole na środku i tak trzeba by przesuwać. Na komputerze pole na środku.
      const przesun = (zachowanie: ScrollBehavior) => {
        const rr = obszar.getBoundingClientRect();
        const cel = waskiEkran ? rr.top - gora - 12 : rr.top - Math.max(gora, (wys - (dolObszaru(obszar) - rr.top)) / 2);
        if (Math.abs(cel) > 40) window.scrollTo({ top: Math.max(0, window.scrollY + cel), behavior: zachowanie });
      };
      przesun(redukcja ? 'auto' : 'smooth');
      // Sekcje strony dorysowują się w trakcie przewijania (leniwe obrazy, animacje wejścia),
      // więc po chwili poprawiamy cel, jeśli się przesunął.
      setTimeout(() => przesun('auto'), redukcja ? 60 : 900);
    }
  }
  try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }

  // Klawiatura na telefonie zmniejsza widoczną część strony (visualViewport).
  // Pole razem z komunikatem pod nim ma zostać nad klawiaturą.
  if (!vv || (el instanceof HTMLInputElement && el.type === 'checkbox')) return;
  let koniec = 0;
  const dosun = () => {
    const widocznyDol = vv.offsetTop + vv.height;
    const rr = obszar.getBoundingClientRect();
    const dol = dolObszaru(obszar);
    if (dol <= widocznyDol - 12) return;
    const o = Math.min(dol - widocznyDol + 16, rr.top - (vv.offsetTop + gora)); // nie chowamy etykiety pod menu
    if (o <= 0) return;
    if (okno) okno.scrollTop += o; else window.scrollBy(0, o);
  };
  const przy = () => { if (Date.now() < koniec) dosun(); else vv.removeEventListener('resize', przy); };
  koniec = Date.now() + 1500;
  vv.addEventListener('resize', przy);
  setTimeout(dosun, redukcja ? 50 : 450);
}

/**
 * Włącza wspólne zachowanie dla formularza:
 *  · `popraw(el)` formularza wywołane też po change i po autouzupełnieniu
 *    (nie tylko po input), żeby czerwone pole gasło, gdy przeglądarka je wypełni,
 *  · zbiorczy komunikat odświeża się po każdej zmianie pól.
 */
export function wlaczFormularz(form: HTMLFormElement, opcje: { przycisk: HTMLElement; popraw?: (el: HTMLInputElement) => void }) {
  dodajStyl();
  let czeka = 0;
  const odswiez = () => {
    clearTimeout(czeka);
    czeka = window.setTimeout(() => {
      const m = form.querySelector<HTMLElement>('[data-la-zbiorczy]');
      if (m && !m.hidden) zbiorczy(form, opcje.przycisk);
    }, 0);
  };
  const zmiana = (el: EventTarget | null) => {
    const p = el as HTMLInputElement | null;
    if (!p || !p.name || !/^(INPUT|TEXTAREA)$/.test(p.tagName) || p.type === 'checkbox') { odswiez(); return; }
    if (opcje.popraw && (p.value || '').trim()) opcje.popraw(p);
    odswiez();
  };
  form.addEventListener('input', () => odswiez());
  form.addEventListener('change', (e) => zmiana(e.target));
  form.addEventListener('animationstart', (e) => { if ((e as AnimationEvent).animationName === 'la-autofill') zmiana(e.target); });
}

/** Odrzucona wysyłka: zbiorczy komunikat i pokazanie pierwszego złego pola. */
export function odrzuc(form: HTMLFormElement, przycisk: HTMLElement, pierwszy: HTMLElement) {
  zbiorczy(form, przycisk);
  pokazPole(pierwszy);
}
