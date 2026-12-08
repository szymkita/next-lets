// Wspólne zachowanie formularzy strony przy odrzuconej wysyłce (9.12.2026).
//
// Każdy formularz sam sprawdza swoje pola (novalidate). Ten moduł dokłada to, czego
// brakowało, a przez co ludzie klikali „Wyślij” i nie wiedzieli, dlaczego nic się nie stało:
//   · przy niezaznaczonej zgodzie krótki tekst pod nią w tym samym stylu co błędy innych pól
//     (klasa błędu formularza, np. kt-err); podświetlenie wiersza robi istniejące .err w CSS formularza,
//     wygląd formularzy się nie zmienia (Szymon, 9.12: „nie chcę, żeby zmieniał się design”),
//   · przewinięcie do pierwszego złego pola i fokus; na telefonie pole z komunikatem
//     zostaje nad klawiaturą (visualViewport),
//   · reakcję na autouzupełnianie: zdarzenie change i animationstart z :-webkit-autofill
//     (Chrome i Safari wpisują wartość bez zdarzenia input). Walidacja i tak czyta
//     wartość z pola w chwili wysyłki, nie ze stanu zapisanego wcześniej.
// Tekst przy zgodzie ma atrybut data-la-komunikat: public/staty.js zapisuje w formularz_odrzucony
// tylko to, czy komunikat był widoczny. Treść pól nie wychodzi poza przeglądarkę.

export const ZGODA_TEKST = 'Zaznaczcie zgodę, żebyśmy mogli odpowiedzieć.';

let stylDodany = false;
function dodajStyl() {
  if (stylDodany) return;
  stylDodany = true;
  const s = document.createElement('style');
  s.textContent = [
    '@keyframes la-autofill{from{opacity:1}to{opacity:1}}',
    'input:-webkit-autofill{animation:la-autofill 1ms}',
  ].join('\n');
  document.head.appendChild(s);
}

let licznik = 0;
function noweId(baza: string) { return `${baza || 'la-f'}-msg-${++licznik}`; }

/**
 * Krótki tekst pod wierszem zgody w stylu błędów danego formularza (`klasa`, np. 'kt-err').
 * `zla` = zgoda niezaznaczona przy próbie wysłania. Podświetlenie wiersza (klasa err) ustawia formularz.
 */
export function zgodaKomunikat(zgoda: HTMLInputElement, wiersz: HTMLElement, zla: boolean, klasa = 'kt-err', tekst = ZGODA_TEKST) {
  dodajStyl();
  let m = wiersz.nextElementSibling as HTMLElement | null;
  if (!m || !m.hasAttribute('data-la-zgoda-msg')) {
    if (!zla) { zgoda.removeAttribute('aria-invalid'); return; }
    m = document.createElement('div');
    m.className = klasa;
    m.id = noweId(zgoda.id);
    m.setAttribute('data-la-zgoda-msg', '');
    m.setAttribute('data-la-komunikat', '');
    m.setAttribute('aria-live', 'polite');
    wiersz.after(m);
    zgoda.setAttribute('aria-describedby', `${zgoda.getAttribute('aria-describedby') || ''} ${m.id}`.trim());
  }
  m.textContent = zla ? tekst : '';
  // klasy błędów pokazują tekst tylko w .err pola; tu decyduje stan zgody
  m.style.display = zla ? 'block' : 'none';
  if (zla) zgoda.setAttribute('aria-invalid', 'true');
  else zgoda.removeAttribute('aria-invalid');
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
 * Włącza wspólne zachowanie dla formularza: `popraw(el)` formularza wywołane też po change
 * i po autouzupełnieniu (nie tylko po input), żeby czerwone pole gasło, gdy przeglądarka je wypełni.
 */
export function wlaczFormularz(form: HTMLFormElement, opcje: { popraw?: (el: HTMLInputElement) => void }) {
  dodajStyl();
  const zmiana = (el: EventTarget | null) => {
    const p = el as HTMLInputElement | null;
    if (!p || !p.name || !/^(INPUT|TEXTAREA)$/.test(p.tagName) || p.type === 'checkbox') return;
    if (opcje.popraw && (p.value || '').trim()) opcje.popraw(p);
  };
  form.addEventListener('change', (e) => zmiana(e.target));
  form.addEventListener('animationstart', (e) => { if ((e as AnimationEvent).animationName === 'la-autofill') zmiana(e.target); });
}

/** Odrzucona wysyłka: przewinięcie do pierwszego złego pola i fokus. */
export function odrzuc(pierwszy: HTMLElement) {
  pokazPole(pierwszy);
}
