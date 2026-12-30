#!/usr/bin/env node
// Programmatic hyper-local landing pages for Palma - English + Spanish.
//
// Reads data/locations.json and emits one static HTML page per metro per
// language:
//   locations/<slug>.html        → https://palma.llc/locations/<slug>
//   es/locations/<slug>.html     → https://palma.llc/es/locations/<slug>
// plus a hub index in each language. Static output = perfect Core Web Vitals.
// EN and ES pages are hreflang-linked and carry an EN/ES nav toggle.
//
// To add a market: add an object to data/locations.json (include localNoteEs)
// and re-run `node scripts/gen-locations.mjs`.
//
// Flags: --links (footer + sitemap snippets), --wizard (region array for the
// homepage picker).

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const DATA = resolve(ROOT, 'data/locations.json');

const GA_ID = 'G-D1NHS1GBDL';
const PHONE = '305-393-0690';
const PHONE_TEL = '+13053930690';
const OG_IMAGE = 'https://palma.llc/images/hero/stages/s9.jpg';
const EN_URL = (slug) => `https://palma.llc/locations/${slug}`;
const ES_URL = (slug) => `https://palma.llc/es/locations/${slug}`;

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const article = (w) => (/^[aeiou]/i.test(String(w).trim()) ? 'an' : 'a');
const countyShort = (c) => c.replace(/ County$/, '');

// Spanish display names for the region tag.
const REGION_ES = {
  'Central Florida': 'Centro de Florida',
  'Tampa Bay': 'Tampa Bay',
  'Northeast Florida': 'Noreste de Florida',
  'Southwest Florida': 'Suroeste de Florida',
  'Space Coast': 'Costa Espacial',
  'Gulf Coast': 'Costa del Golfo',
  'Central East Coast': 'Costa Este Central',
  'Treasure Coast': 'Costa del Tesoro',
  'Greater Orlando': 'Área de Orlando',
  'North Central Florida': 'Centro-Norte de Florida',
  'North Florida': 'Norte de Florida',
  'Northwest Florida': 'Noroeste de Florida',
  'Florida Keys': 'Los Cayos de Florida',
};

// ---------------------------------------------------------------------------
// Municipal citation / violation types. These are verifiable, universally-real
// Florida code-violation CATEGORIES - not fabricated ordinance section numbers.
// Each becomes a citation page per city (/violations/<location>/<slug>), and
// the per-city uniqueness comes from the location's county, building dept, and
// local flood/wind notes. If real jurisdiction-specific citations are supplied,
// swap label/what/fix here and everything downstream updates.
// ---------------------------------------------------------------------------
const VIOLATIONS = [
  {
    slug: 'unpermitted-work',
    en: { label: 'Unpermitted Work & Alterations', tag: 'UNPERMITTED WORK',
      what: 'additions, renovations, or structural changes made without a required building permit',
      fix: 'after-the-fact permitting, as-built or sealed drawings where the code requires them, and the re-inspections needed to legalize the work' },
    es: { label: 'Trabajo Sin Permiso y Alteraciones', tag: 'TRABAJO SIN PERMISO',
      what: 'ampliaciones, renovaciones o cambios estructurales hechos sin el permiso de construcción requerido',
      fix: 'permisos posteriores al hecho, planos as-built o sellados cuando el código lo exige, y las reinspecciones necesarias para legalizar el trabajo' },
  },
  {
    slug: 'expired-permits',
    en: { label: 'Expired Permits', tag: 'EXPIRED PERMITS',
      what: 'permits that were pulled but never finalized and have since lapsed',
      fix: 'reactivating or re-permitting the work, completing the missing inspections, and reaching final sign-off' },
    es: { label: 'Permisos Vencidos', tag: 'PERMISOS VENCIDOS',
      what: 'permisos que se sacaron pero nunca se finalizaron y ya han caducado',
      fix: 'reactivar o volver a permisar el trabajo, completar las inspecciones faltantes y llegar a la aprobación final' },
  },
  {
    slug: 'open-permits',
    en: { label: 'Open Permits', tag: 'OPEN PERMITS',
      what: 'permits still open on the record because a final inspection was never passed, a frequent surprise at closing',
      fix: 'pulling the record, identifying the missing inspections, and coordinating the closeout so a sale can move forward' },
    es: { label: 'Permisos Abiertos', tag: 'PERMISOS ABIERTOS',
      what: 'permisos que siguen abiertos en el registro porque nunca se aprobó la inspección final, una sorpresa frecuente en el cierre',
      fix: 'extraer el registro, identificar las inspecciones faltantes y coordinar el cierre para que una venta pueda avanzar' },
  },
  {
    slug: 'code-violations-liens',
    en: { label: 'Code Violations & Liens', tag: 'CODE VIOLATIONS',
      what: 'code-enforcement cases and liens for unpermitted work or property-maintenance issues, often with daily fines accruing',
      fix: 'mapping the corrections, coordinating after-the-fact permit applications through licensed pros, and preparing the closeout submittals for the jurisdiction' },
    es: { label: 'Violaciones de Código y Gravámenes', tag: 'VIOLACIONES DE CÓDIGO',
      what: 'casos de cumplimiento de código y gravámenes por trabajo sin permiso o problemas de mantenimiento, a menudo con multas diarias',
      fix: 'trazar las correcciones, coordinar las solicitudes de permisos posteriores al hecho con profesionales con licencia, y preparar los documentos de cierre para la jurisdicción' },
  },
];

// ---------------------------------------------------------------------------
// Language packs. Each returns the human-readable strings for one language;
// the template pulls everything from here so EN/ES stay structurally identical.
// ---------------------------------------------------------------------------
function pack(langCode) {
  const es = langCode === 'es';
  return {
    code: langCode,
    htmlLang: es ? 'es' : 'en',
    outDir: es ? 'es/locations' : 'locations',
    selfUrl: es ? ES_URL : EN_URL,
    homeUrl: es ? 'https://palma.llc/es' : 'https://palma.llc/',
    hubUrl: es ? 'https://palma.llc/es/locations' : 'https://palma.llc/locations',
    localNote: (l) => (es ? l.localNoteEs : l.localNote),
    // nav
    nav: es
      ? { brandHref: '/es', s: ['/es/services', 'Servicios'], t: ['/es#tool', 'Herramientas'], a: ['/es#about', 'Nosotros'], c: ['#estimate', 'Contacto'], toggle: (slug) => [`/locations/${slug}`, 'EN'] }
      : { brandHref: '/', s: ['/services', 'Services'], t: ['/#tool', 'Tools'], a: ['/how-it-works', 'How it works'], c: ['#estimate', 'Contact'], toggle: (slug) => [`/es/locations/${slug}`, 'ES'] },
    svcHref: es
      ? { permit: '/es/permitting', code: '/es/code-violations', dwg: '/es/drawings-engineering', insp: '/es/inspections-signoff' }
      : { permit: '/permitting', code: '/code-violations', dwg: '/drawings-engineering', insp: '/inspections-signoff' },
    // head
    title: (l) => (es
      ? `${l.cityName}: permisos de construcción y resolución de violaciones | Palma`
      : `${l.cityName} Building Permits & Code Violation Resolution | Palma`),
    metaDesc: (l) => (es
      ? `Cierra permisos vencidos y resuelve violaciones de código en ${l.cityName} y ${l.countyName}. Palma te conecta con socios locales de ingeniería y construcción con licencia. Presupuesto gratis: ${PHONE}.`
      : l.metaDescription),
    ogTitle: (l) => (es
      ? `Permisos de construcción y violaciones de código en ${l.cityName}`
      : l.heroTitle),
    // hero
    eyebrow: (l) => `● ${esc(l.countyName)} · ${esc(es ? (REGION_ES[l.region] || l.region) : l.region)}`,
    h1: (l) => (es
      ? `Permisos y cumplimiento en<br><i>${esc(l.cityName)} y ${esc(l.countyName)}.</i>`
      : `Navigating Permits &amp; Compliance in<br><i>${esc(l.cityName)} and ${esc(l.countyName)}.</i>`),
    heroLead: (l) => (es
      ? `Permisos de construcción y violaciones de código en ${esc(l.cityName)}. Palma Building Solutions es tu único punto de contacto para permisos, cierre de permisos vencidos y resolución de violaciones de código en ${esc(l.cityName)} y ${esc(l.countyName)}, te emparejamos con una red de ingenieros y contratistas con licencia en Florida, desde la primera llamada hasta un permiso cerrado y en regla.`
      : `${esc(l.heroTitle)}. Palma Building Solutions is your single point of contact for permits, expired-permit closeouts, and code-violation resolution across ${esc(l.cityName)} and ${esc(l.countyName)}, pairing you with a vetted network of Florida-licensed engineers and contractors from the first call to a closed, compliant permit.`),
    btnEstimate: es ? 'Presupuesto gratis' : 'Get a free estimate',
    btnCall: es ? `Llama al ${PHONE}` : `Call ${PHONE}`,
    // tool card
    toolLab: es ? 'Consulta gratis de permisos y violaciones' : 'Free permit & violation check',
    toolHead: (l) => (es ? `Mira qué hay registrado para tu propiedad en ${esc(l.cityName)}.` : `See what's on record for your ${esc(l.cityName)} property.`),
    toolPara: (l) => (es
      ? `Ingresa la dirección. Nuestra herramienta gratuita extrae los registros de propiedad y permisos de ${esc(l.countyName)} y detecta trabajo sin permiso en segundos, y luego trazamos los siguientes pasos para ponerlo en regla.`
      : `Enter the address. Our free tool pulls ${esc(l.countyName)} property and permit records and flags unpermitted work in seconds, then we map the next steps to bring it into compliance.`),
    toolPlaceholder: (l) => (es ? `Ingresa una dirección o folio en ${l.cityName}` : `Enter ${article(l.cityName)} ${l.cityName} property address or folio…`),
    toolBtn: es ? 'Consultar propiedad' : 'Check this property',
    toolFine: es ? `Búsqueda en vivo de registros del condado. Sin registro. O llama al <a href="tel:${PHONE_TEL}" style="color:#e8915f">${PHONE}</a> y la hacemos contigo.` : `Live county-records search. No login. Or call <a href="tel:${PHONE_TEL}" style="color:#e8915f">${PHONE}</a> and we'll run it with you.`,
    // sections
    handleTitle: (l) => (es ? `Qué coordinamos en <i>${esc(l.cityName)}</i>` : `What we coordinate in <i>${esc(l.cityName)}</i>`),
    handleItems: (l) => (es
      ? [`Extraer el registro de permisos y código de ${esc(l.countyName)} de tu propiedad`, `Cerrar permisos abiertos y vencidos que dejaron dueños o contratistas anteriores`, `Trazar las correcciones que requiere una violación de código y coordinar el arreglo`, `Preparar y sellar planos con socios de ingeniería con licencia`, `Coordinar inspecciones y cerrar formalmente el caso`]
      : [`Pull the ${esc(l.countyName)} permit and code record for your property`, `Close open and expired permits left behind by prior owners or contractors`, `Map the corrections a code violation requires and coordinate the fix`, `Prepare and seal drawings through licensed engineering partners`, `Coordinate inspections and get the case formally closed`]),
    noteLabel: (l) => (es ? `Nota local, ${esc(l.cityName)}.` : `Local note, ${esc(l.cityName)}.`),
    howTitle: es ? `Cómo <i>funciona</i>` : `How it <i>works</i>`,
    steps: (l) => (es
      ? [['01', 'Dinos la dirección', `Extraemos el registro de permisos y código de ${esc(l.cityName)} y confirmamos exactamente a qué te enfrentas.`], ['02', 'Armamos el plan', `Un alcance claro y un camino fijo a través de ${esc(l.buildingDeptName)}, gestionado por profesionales con licencia en Florida.`], ['03', 'Cerrado y en regla', `Inspecciones aprobadas, comentarios resueltos y tu propiedad en plena regularidad legal.`]]
      : [['01', 'Tell us the address', `We pull the ${esc(l.cityName)} permit and code record and confirm exactly what you're dealing with.`], ['02', 'We build the plan', `A clear scope and a fixed path through the ${esc(l.buildingDeptName)}, handled by licensed Florida pros.`], ['03', 'Closed and compliant', `Inspections passed, comments cleared, and your property in full legal standing.`]]),
    helpTitle: (l) => (es ? `Cómo <i>ayudamos</i> a ${esc(l.cityName)}` : `How we <i>help</i> ${esc(l.cityName)}`),
    svc: (l) => (es
      ? [['Permisos', `Permisos nuevos y vencidos gestionados y coordinados con ${esc(l.countyName)} en tu nombre.`], ['Violaciones de código', `Resolvemos trabajos sin permiso y permisos vencidos y regularizamos el caso.`], ['Planos e ingeniería', `Preparados y sellados por socios de ingeniería con licencia en Florida, hechos para pasar la revisión.`], ['Inspecciones y cierre', `Coordinadas con inspectores con licencia y proveedores privados, etapa por etapa.`]]
      : [['Permitting', `New and expired permits navigated and coordinated with ${esc(l.countyName)} on your behalf.`], ['Code violations', `Clear ${esc(l.commonViolation)} and bring the case back into legal standing.`], ['Drawings & engineering', `Prepared and sealed by licensed Florida engineering partners, built to pass review.`], ['Inspections & sign-off', `Coordinated through licensed inspectors and private providers, stage by stage.`]]),
    svcMore: es ? 'Más información →' : 'Learn more →',
    saysTitle: es ? `Lo que dicen los <i>clientes</i>` : `What clients <i>say</i>`,
    reviewLabel: es ? 'Reseña verificada de Google' : 'Verified Google review',
    faqTitle: (l) => (es ? `Preguntas frecuentes de permisos y cumplimiento en <i>${esc(l.cityName)}</i>` : `${esc(l.cityName)} permits &amp; compliance <i>FAQ</i>`),
    estimateEyebrow: es ? '● PRESUPUESTO GRATIS' : '● FREE ESTIMATE',
    estimateTitle: (l) => (es ? `Empieza tu proyecto en <i>${esc(l.cityName)}</i>` : `Start your <i>${esc(l.cityName)}</i> project`),
    estimateLead: es ? `Cuéntanos y te contactamos rápido. ¿Prefieres hablar? Llama al <a href="tel:${PHONE_TEL}" style="color:var(--gold)">${PHONE}</a>.` : `Tell us about it and we'll reach out fast. Prefer to talk? Call <a href="tel:${PHONE_TEL}" style="color:var(--gold)">${PHONE}</a>.`,
    form: es
      ? { name: 'Nombre completo*', phone: 'Teléfono*', email: 'Email*', addr: 'Dirección de la propiedad', msg: 'Describe brevemente tu proyecto (opcional)', submit: 'Solicitar mi presupuesto gratis', sending: 'Enviando…', invalid: 'Ingresa tu nombre, teléfono y un correo válido.', ok: '¡Gracias! Recibimos tu solicitud y te contactaremos pronto.', gerr: `Algo salió mal. Llama al ${PHONE}.`, nerr: `Error de red. Llama al ${PHONE}.`, tag: 'Solicitud de presupuesto' }
      : { name: 'Full name*', phone: 'Phone*', email: 'Email*', addr: 'Property address', msg: 'Briefly describe your project (optional)', submit: 'Request my free estimate', sending: 'Sending…', invalid: 'Please enter your name, phone, and a valid email.', ok: 'Thanks! We received your request and will reach out shortly.', gerr: `Something went wrong. Please call ${PHONE}.`, nerr: `Network error. Please call ${PHONE}.`, tag: 'Website estimate request' },
    otherTitle: es ? `Otras <i>áreas de servicio</i> en Florida` : `Other Florida <i>service areas</i>`,
    nearbyText: (l) => {
      if (!Array.isArray(l.nearby) || !l.nearby.length) return '';
      const list = l.nearby.map(esc).join(', ');
      return es ? `Palma también atiende ${list} y el resto de ${esc(l.countyName)}.` : `Palma also serves ${list}, and the rest of ${esc(l.countyName)}.`;
    },
    otherLinkText: (l) => (es ? `Permisos y cumplimiento en ${esc(l.cityName)} (${esc(countyShort(l.countyName))})` : `Permits &amp; compliance in ${esc(l.cityName)} (${esc(countyShort(l.countyName))})`),
    footer: es
      ? `Palma Building Solutions, LLC · 5409 Overseas Highway #2258, Marathon, FL 33050 · Permisos y cumplimiento en los 67 condados de Florida · <a href="tel:${PHONE_TEL}">(305) 393-0690</a> · <a href="mailto:office@palma.llc">office@palma.llc</a><br>\n    © Palma Building Solutions, LLC, una empresa de permisos y coordinación de proyectos. La ingeniería y la construcción las realizan profesionales con licencia en Florida de nuestra red. Algunas empresas de la red están afiliadas a Palma por propiedad común o familia. Palma Building Solutions no es un contratista ni una firma de ingeniería y no está afiliada a ninguna ciudad ni condado.`
      : `Palma Building Solutions, LLC · 5409 Overseas Highway #2258, Marathon, FL 33050 · Permitting and compliance across all 67 Florida counties · <a href="tel:${PHONE_TEL}">(305) 393-0690</a> · <a href="mailto:office@palma.llc">office@palma.llc</a><br>\n    © Palma Building Solutions, LLC, a permitting and project-coordination company. Engineering and construction are performed by Florida-licensed professionals in our network. Some network companies are affiliated with Palma through common ownership or family. Palma Building Solutions is not a contractor or engineering firm and is not affiliated with any city or county.`,
    // JSON-LD
    ldDesc: (l) => (es ? `Concierge de permisos y cumplimiento de Florida en ${l.cityName} y ${l.countyName}.` : `Florida's permitting and compliance concierge in ${l.cityName} and ${l.countyName}.`),
    breadcrumbHome: es ? ['Inicio', 'https://palma.llc/es'] : ['Home', 'https://palma.llc/'],
    breadcrumbAreas: es ? ['Áreas de servicio', 'https://palma.llc/es/locations'] : ['Service areas', 'https://palma.llc/locations'],
    faqItems: (l) => (es
      ? [
          { q: `¿Palma gestiona permisos y violaciones de código en ${l.cityName}?`, a: `Sí. Palma coordina el trabajo de permisos y cumplimiento en ${l.cityName} y ${l.countyName}, y te conecta con ingenieros y contratistas con licencia en Florida que realizan el trabajo.` },
          { q: `¿Qué departamento de construcción atiende ${l.cityName}?`, a: `La mayoría del trabajo en ${l.countyName} se tramita a través de ${l.buildingDeptName}, aunque las ciudades incorporadas suelen emitir permisos en sus propios portales. Confirmamos qué autoridad tiene tu registro antes de hacer cualquier otra cosa.` },
          { q: `¿Palma es un contratista o ingeniero?`, a: `No. Palma Building Solutions es una empresa de permisos y coordinación de proyectos. La ingeniería y la construcción las realiza una red de profesionales con licencia en Florida.` },
        ]
      : [
          { q: `Does Palma handle permits and code violations in ${l.cityName}?`, a: `Yes. Palma coordinates permitting and compliance work throughout ${l.cityName} and ${l.countyName}, and connects you with Florida-licensed engineers and contractors who perform the work.` },
          { q: `Which building department handles ${l.cityName}?`, a: `Most ${l.countyName} work runs through the ${l.buildingDeptName}, though incorporated cities often permit on their own portals. We confirm which authority holds your record before doing anything else.` },
          { q: `Is Palma a contractor or engineer?`, a: `No. Palma Building Solutions is a permitting and project-coordination company. The engineering and construction are performed by a vetted network of Florida-licensed professionals.` },
        ]),
    hubTitle: es ? 'Áreas de servicio en Florida | Palma Building Solutions' : 'Florida Service Areas | Palma Building Solutions',
    hubDesc: es ? `Palma Building Solutions gestiona permisos, cierre de permisos vencidos y resolución de violaciones de código en las principales metrópolis de Florida, Orlando, Tampa, Jacksonville y más. Presupuesto gratis: ${PHONE}.` : `Palma Building Solutions handles permits, expired-permit closeouts, and code-violation resolution across Florida's major metros, Orlando, Tampa, Jacksonville, and more. Free estimate: ${PHONE}.`,
    hubEyebrow: es ? '● ÁREAS DE SERVICIO EN FLORIDA' : '● FLORIDA SERVICE AREAS',
    hubH1: es ? `Permisos y cumplimiento, <i>en todo el estado.</i>` : `Permits &amp; compliance, <i>statewide.</i>`,
    hubLead: es ? `Palma coordina permisos, cierre de permisos vencidos y resolución de violaciones de código en los 67 condados de Florida, con orientación local dedicada para estas principales metrópolis.` : `Palma coordinates permitting, expired-permit closeouts, and code-violation resolution across all 67 Florida counties, with dedicated local guidance for these major metros.`,
    hubBtn: es ? 'Consultar una propiedad' : 'Check a property',
    hubChoose: es ? `Elige tu <i>región</i>` : `Choose your <i>region</i>`,
    hubCard: (l) => (es ? `${esc(l.countyName)} · ${esc(REGION_ES[l.region] || l.region)}. Permisos, cierre de permisos vencidos y resolución de violaciones de código.` : `${esc(l.countyName)} · ${esc(l.region)}. Permits, expired-permit closeouts, and code-violation resolution.`),
    hubView: (l) => (es ? `Ver ${esc(l.cityName)} →` : `View ${esc(l.cityName)} →`),
  };
}

function hreflang(slug) {
  return `<link rel="alternate" hreflang="en" href="${EN_URL(slug)}" />
<link rel="alternate" hreflang="es" href="${ES_URL(slug)}" />
<link rel="alternate" hreflang="x-default" href="${EN_URL(slug)}" />`;
}

function jsonLd(loc, L) {
  const url = L.selfUrl(loc.slug);
  const lb = {
    '@context': 'https://schema.org', '@type': 'LocalBusiness',
    name: `Palma Building Solutions, ${loc.cityName} Region`,
    description: L.ldDesc(loc), telephone: PHONE, url, image: OG_IMAGE,
    address: { '@type': 'PostalAddress', addressRegion: 'FL', addressLocality: loc.cityName },
    areaServed: [{ '@type': 'AdministrativeArea', name: loc.countyName }, { '@type': 'AdministrativeArea', name: loc.cityName }],
  };
  const faq = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: L.faqItems(loc).map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) };
  const bc = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: L.breadcrumbHome[0], item: L.breadcrumbHome[1] },
    { '@type': 'ListItem', position: 2, name: L.breadcrumbAreas[0], item: L.breadcrumbAreas[1] },
    { '@type': 'ListItem', position: 3, name: `${loc.cityName}, FL`, item: url },
  ] };
  return JSON.stringify([lb, faq, bc]);
}

function otherLinks(all, current, L, max = 9) {
  const others = all.filter((l) => l.slug !== current.slug);
  const same = others.filter((l) => l.region === current.region);
  const rest = others.filter((l) => l.region !== current.region);
  return [...same, ...rest].slice(0, max)
    .map((l) => `<a href="${L.code === 'es' ? '/es' : ''}/locations/${l.slug}">${L.otherLinkText(l)}</a>`).join('');
}

function nearbyLocations(all, current, max = 5) {
  const others = all.filter((l) => l.slug !== current.slug);
  const same = others.filter((l) => l.region === current.region);
  const rest = others.filter((l) => l.region !== current.region);
  return [...same, ...rest].slice(0, max);
}

function locHref(L, slug) {
  return `${L.code === 'es' ? '/es' : ''}/locations/${slug}`;
}

function joinLinks(items) {
  if (!items.length) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

function locationCrumb(loc, L) {
  const es = L.code === 'es';
  const home = es ? '/es' : '/';
  const areas = es ? '/es/locations' : '/locations';
  return es
    ? `<a href="${home}">Inicio</a> / <a href="${areas}">Áreas de servicio</a> / <span>${esc(loc.cityName)}, FL</span>`
    : `<a href="${home}">Home</a> / <a href="${areas}">Service areas</a> / <span>${esc(loc.cityName)}, FL</span>`;
}

function locationInCopy(loc, all, L) {
  const es = L.code === 'es';
  const nearby = nearbyLocations(all, loc).map((l) =>
    `<a href="${locHref(L, l.slug)}">${es ? 'permisos y cumplimiento en' : 'building permits and compliance in'} ${esc(l.cityName)}, ${esc(l.countyName)}</a>`
  );
  const viol = VIOLATIONS.map((v) =>
    `<a href="${L.code === 'es' ? '/es' : ''}/violations/${loc.slug}/${v.slug}">${esc(v[L.code].label)} ${es ? 'en' : 'in'} ${esc(loc.cityName)}</a>`
  );
  if (es) {
    return `<p class="lead2 incopy">En ${esc(loc.cityName)} y ${esc(loc.countyName)}, Palma coordina <a href="${L.svcHref.permit}">permisos de construcción y trámites en Florida</a>, <a href="${L.svcHref.code}">resolución de violaciones de código</a>, <a href="${L.svcHref.dwg}">planos de permiso e ingeniería</a> e <a href="${L.svcHref.insp}">inspecciones y aprobación final</a>. Los casos locales más comunes incluyen ${joinLinks(viol).replace(/ and /g, ' y ')}. También cubrimos mercados cercanos como ${joinLinks(nearby).replace(/ and /g, ' y ')}.</p>`;
  }
  return `<p class="lead2 incopy">For properties in ${esc(loc.cityName)} and ${esc(loc.countyName)}, Palma coordinates <a href="${L.svcHref.permit}">Florida building permits and permit expediting</a>, <a href="${L.svcHref.code}">code violation removal</a>, <a href="${L.svcHref.dwg}">permit drawings and engineering</a>, and <a href="${L.svcHref.insp}">inspections and final sign-off</a>. Common local cases include ${joinLinks(viol)}. Nearby coverage includes ${joinLinks(nearby)}.</p>`;
}

function faqVisible(items) {
  return items.map((f) => `<div class="faqitem"><h3>${esc(f.q)}</h3><p>${esc(f.a)}</p></div>`).join('');
}

function page(loc, all, L) {
  const [ts, tl] = L.nav.toggle(loc.slug);
  const faqHtml = faqVisible(L.faqItems(loc));
  const handleHtml = L.handleItems(loc).map((i) => `<li>${i}</li>`).join('');
  const stepsHtml = L.steps(loc).map(([n, h, p]) => `<div class="step"><div class="n">${n}</div><h4>${esc(h)}</h4><p>${p}</p></div>`).join('');
  const svcHrefs = [L.svcHref.permit, L.svcHref.code, L.svcHref.dwg, L.svcHref.insp];
  const svcHtml = L.svc(loc).map(([h, p], i) => `<a class="svccard" href="${svcHrefs[i]}"><h4>${esc(h)}</h4><p>${p}</p><span class="go">${L.svcMore}</span></a>`).join('');

  return `<!DOCTYPE html>
<html lang="${L.htmlLang}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(L.title(loc))}</title>
<meta name="description" content="${esc(L.metaDesc(loc))}" />
<link rel="canonical" href="${L.selfUrl(loc.slug)}" />
${hreflang(loc.slug)}
<meta name="theme-color" content="#f6f2e9" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<script async src="https://www.googletagmanager.com/gtag/js?id=${GA_ID}"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_ID}');window.track=function(n,p){try{gtag('event',n,p||{});}catch(e){}};</script>
<meta property="og:type" content="website" />
<meta property="og:url" content="${L.selfUrl(loc.slug)}" />
<meta property="og:title" content="${esc(L.ogTitle(loc))}" />
<meta property="og:description" content="${esc(L.metaDesc(loc))}" />
<meta property="og:image" content="${OG_IMAGE}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(L.ogTitle(loc))}" />
<meta name="twitter:image" content="${OG_IMAGE}" />
<script type="application/ld+json">${jsonLd(loc, L)}</script>
<link rel="stylesheet" href="/svc.css" />
<style>
  .lookup{background:var(--ink2);color:var(--paper);border-radius:14px;padding:28px 30px;margin-top:28px;max-width:860px}
  .lookup .lab{color:#e7b9a6;font-size:12px;letter-spacing:.16em;font-weight:700;text-transform:uppercase}
  .lookup b{display:block;font-family:"Fraunces",Georgia,serif;font-weight:500;color:#fff;font-size:22px;margin:10px 0 6px}
  .lookup p{color:#c9c1b1;font-size:14.5px;line-height:1.55;margin:0 0 16px;max-width:640px}
  .lookup .row{display:flex;gap:10px;flex-wrap:wrap}
  .lookup input{flex:1;min-width:220px;background:#322d22;border:1px solid #4a4435;color:#fff;border-radius:8px;padding:13px 14px;font-size:15px}
  .lookup input::placeholder{color:#9a9486}
  .lookup button{background:var(--accent);color:#fff;font-weight:600;border:0;border-radius:8px;padding:13px 22px;font-size:15px;cursor:pointer}
  .lookup button:hover{background:var(--accent2)}
  .lookup .fine{color:#9a9486;font-size:12.5px;margin-top:12px}
</style>
</head>
<body>
<nav>
  <a class="brand" href="${L.nav.brandHref}"><span class="mark">▲</span><b>PALMA</b><span>BUILDING SOLUTIONS</span></a>
  <div class="navlinks"><a href="${L.nav.s[0]}">${L.nav.s[1]}</a><a href="${L.nav.t[0]}">${L.nav.t[1]}</a><a href="${L.nav.a[0]}">${L.nav.a[1]}</a><a href="${L.nav.c[0]}">${L.nav.c[1]}</a><a href="${ts}" title="${L.code === 'es' ? 'English' : 'Español'}">${tl}</a><a class="navcta" href="tel:${PHONE_TEL}">${PHONE}</a></div>
</nav>

<div class="wrap crumbwrap">
  <nav class="breadcrumb" aria-label="Breadcrumb">${locationCrumb(loc, L)}</nav>
</div>

<header class="hero">
  <div class="wrap">
    <span class="eyebrow">${L.eyebrow(loc)}</span>
    <h1 class="serif">${L.h1(loc)}</h1>
    <p class="lead">${L.heroLead(loc)}</p>
    <div class="btns"><a class="btn solid" href="#estimate">${L.btnEstimate}</a><a class="btn ghost" href="tel:${PHONE_TEL}">${L.btnCall}</a></div>

    <div class="lookup">
      <span class="lab">${esc(L.toolLab)}</span>
      <b>${L.toolHead(loc)}</b>
      <p>${L.toolPara(loc)}</p>
      <div class="row">
        <input id="taddr" placeholder="${esc(L.toolPlaceholder(loc))}" aria-label="${esc(loc.cityName)}" />
        <button id="trun" type="button">${L.toolBtn}</button>
      </div>
      <div class="fine">${L.toolFine}</div>
    </div>
  </div>
</header>

<section class="block">
  <div class="wrap">
    <h2 class="sec serif">${L.handleTitle(loc)}</h2>
    <ul class="handle">${handleHtml}</ul>
    <div class="note"><b>${L.noteLabel(loc)}</b> ${esc(L.localNote(loc))}</div>
    ${locationInCopy(loc, all, L)}
  </div>
</section>

<section class="block alt">
  <div class="wrap">
    <h2 class="sec serif">${L.howTitle}</h2>
    <div class="steps">${stepsHtml}</div>
  </div>
</section>

<section class="block">
  <div class="wrap">
    <h2 class="sec serif">${L.helpTitle(loc)}</h2>
    <div class="svcgrid">${svcHtml}</div>
  </div>
</section>
${localViolationList(loc, L)}
<section class="block alt">
  <div class="wrap">
    <h2 class="sec serif">${L.saysTitle}</h2>
    <div class="quote"><div class="q">"I'm very grateful for the inspection on my house. The process was easy to schedule, fast, with great results. You guys are the best."</div><div class="who">Ileana Kluge · ${L.reviewLabel} ★★★★★</div></div>
    <div class="quote"><div class="q">"Great staff. They were able to resolve onsite pre-existing conditions and assisted us to successfully complete the project."</div><div class="who">Pablo A. Rios · ${L.reviewLabel} ★★★★★</div></div>
  </div>
</section>

<section class="block">
  <div class="wrap">
    <h2 class="sec serif">${L.faqTitle(loc)}</h2>
    <div class="faq">${faqHtml}</div>
  </div>
</section>

<section class="block alt" id="estimate">
  <div class="wrap">
    <span class="eyebrow">${L.estimateEyebrow}</span>
    <h2 class="sec serif">${L.estimateTitle(loc)}</h2>
    <p class="lead">${L.estimateLead}</p>
    <form class="lf" id="leadform" novalidate>
      <div class="two"><input id="lf-name" placeholder="${esc(L.form.name)}" autocomplete="name"><input id="lf-phone" type="tel" placeholder="${esc(L.form.phone)}" autocomplete="tel"></div>
      <div class="two"><input id="lf-email" type="email" placeholder="${esc(L.form.email)}" autocomplete="email"><input id="lf-addr" placeholder="${esc(L.form.addr)}" autocomplete="street-address"></div>
      <textarea id="lf-msg" placeholder="${esc(L.form.msg)}"></textarea>
      <button class="submit" id="lf-submit" type="submit">${esc(L.form.submit)}</button>
      <div class="status" id="lf-status" role="status"></div>
    </form>
  </div>
</section>
${ahjSection(loc, L)}
${codeAndNews(loc, L)}
<section class="block">
  <div class="wrap">
    <h2 class="sec serif" style="font-size:22px">${L.otherTitle}</h2>
    <p style="color:var(--muted);margin-top:6px;font-size:14px">${L.nearbyText(loc)}</p>
    <div class="links">${otherLinks(all, loc, L)}</div>
  </div>
</section>

<footer>
  <div class="wrap">
    ${L.footer}
  </div>
</footer>

<script>
(function(){
  var btn=document.getElementById("trun"),addr=document.getElementById("taddr");
  if(btn&&addr){
    var go=function(){var a=encodeURIComponent((addr.value||"").trim());if(window.track)track("tool_open",{page:"${loc.slug}",lang:"${L.code}",has_address:!!a});window.open("https://permit-check-mvp.vercel.app/"+(a?("?address="+a):""),"_blank");};
    btn.onclick=go;addr.addEventListener("keydown",function(e){if(e.key==="Enter")go();});
  }
  document.addEventListener("click",function(e){if(!e.target.closest)return;var t=e.target.closest('a[href^="tel:"]');if(t&&window.track)track("phone_click");});
  var lf=document.getElementById("leadform"); if(!lf)return;
  lf.addEventListener("submit",function(e){
    e.preventDefault();
    var v=function(id){return (document.getElementById(id).value||"").trim();};
    var name=v("lf-name"),phone=v("lf-phone"),email=v("lf-email"),ad=v("lf-addr"),msg=v("lf-msg");
    var st=document.getElementById("lf-status"),sb=document.getElementById("lf-submit");
    st.className="status";st.textContent="";
    if(!name||!phone||!/.+@.+\\..+/.test(email)){st.className="status err";st.textContent=${JSON.stringify(L.form.invalid)};return;}
    var body={name:name,email:email,message:"[${L.form.tag}]\\nPage: ${loc.cityName} (${L.code})\\nPhone: "+phone+"\\nAddress: "+(ad||"-")+"\\n\\n"+(msg||"-")};
    sb.disabled=true;sb.textContent=${JSON.stringify(L.form.sending)};
    fetch("/api/support",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})
      .then(function(r){return r.json().then(function(j){return {ok:r.ok,j:j};});})
      .then(function(res){if(res.ok){if(window.track)track("generate_lead",{page:"${loc.slug}",lang:"${L.code}"});lf.reset();st.className="status ok";st.textContent=${JSON.stringify(L.form.ok)};}else{st.className="status err";st.textContent=(res.j&&res.j.message)||${JSON.stringify(L.form.gerr)};}})
      .catch(function(){st.className="status err";st.textContent=${JSON.stringify(L.form.nerr)};})
      .finally(function(){sb.disabled=false;sb.textContent=${JSON.stringify(L.form.submit)};});
  });
})();
</script>
</body>
</html>
`;
}

function hubPage(all, L) {
  const cards = all.map((l) => `<a class="svccard" href="${L.code === 'es' ? '/es' : ''}/locations/${l.slug}"><h4>${esc(l.cityName)}</h4><p>${L.hubCard(l)}</p><span class="go">${L.hubView(l)}</span></a>`).join('');
  const bc = JSON.stringify({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: L.breadcrumbHome[0], item: L.breadcrumbHome[1] },
    { '@type': 'ListItem', position: 2, name: L.breadcrumbAreas[0], item: L.breadcrumbAreas[1] },
  ] });
  const toolsHref = L.code === 'es' ? '/es#tool' : '/#tool';
  const altHub = L.code === 'es' ? 'https://palma.llc/locations' : 'https://palma.llc/es/locations';
  const altLang = L.code === 'es' ? 'en' : 'es';
  return `<!DOCTYPE html>
<html lang="${L.htmlLang}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(L.hubTitle)}</title>
<meta name="description" content="${esc(L.hubDesc)}" />
<link rel="canonical" href="${L.hubUrl}" />
<link rel="alternate" hreflang="${L.htmlLang}" href="${L.hubUrl}" />
<link rel="alternate" hreflang="${altLang}" href="${altHub}" />
<link rel="alternate" hreflang="x-default" href="https://palma.llc/locations" />
<meta name="theme-color" content="#f6f2e9" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<script async src="https://www.googletagmanager.com/gtag/js?id=${GA_ID}"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_ID}');window.track=function(n,p){try{gtag('event',n,p||{});}catch(e){}};</script>
<meta property="og:type" content="website" />
<meta property="og:url" content="${L.hubUrl}" />
<meta property="og:title" content="${esc(L.hubTitle)}" />
<meta property="og:image" content="${OG_IMAGE}" />
<script type="application/ld+json">${bc}</script>
<link rel="stylesheet" href="/svc.css" />
</head>
<body>
<nav>
  <a class="brand" href="${L.nav.brandHref}"><span class="mark">▲</span><b>PALMA</b><span>BUILDING SOLUTIONS</span></a>
  <div class="navlinks"><a href="${L.nav.s[0]}">${L.nav.s[1]}</a><a href="${toolsHref}">${L.nav.t[1]}</a><a href="${L.nav.c[0]}">${L.nav.c[1]}</a><a class="navcta" href="tel:${PHONE_TEL}">${PHONE}</a></div>
</nav>
<div class="wrap crumbwrap">
  <nav class="breadcrumb" aria-label="Breadcrumb">${L.code === 'es' ? '<a href="/es">Inicio</a> / <span>Áreas de servicio</span>' : '<a href="/">Home</a> / <span>Service areas</span>'}</nav>
</div>
<header class="hero">
  <div class="wrap">
    <span class="eyebrow">${L.hubEyebrow}</span>
    <h1 class="serif">${L.hubH1}</h1>
    <p class="lead">${L.hubLead}</p>
    <div class="btns"><a class="btn solid" href="${toolsHref}">${L.hubBtn}</a><a class="btn ghost" href="tel:${PHONE_TEL}">${L.btnCall}</a></div>
  </div>
</header>
<section class="block">
  <div class="wrap">
    <h2 class="sec serif">${L.hubChoose}</h2>
    <div class="svcgrid">${cards}</div>
  </div>
</section>
<footer>
  <div class="wrap">
    ${L.footer}
  </div>
</footer>
</body>
</html>
`;
}

// ---------------------------------------------------------------------------
// LocalViolationList - minimalist text-link grid on each city page, linking to
// that city's citation pages. Placed below the service stack.
// ---------------------------------------------------------------------------
function localViolationList(loc, L) {
  const es = L.code === 'es';
  const base = es ? '/es/violations' : '/violations';
  const title = es
    ? `Violaciones de código y citaciones comunes en <i>${esc(loc.cityName)}</i>`
    : `Common Code Violations &amp; Citations in <i>${esc(loc.cityName)}</i>`;
  const sub = es
    ? `Los problemas que coordinamos con más frecuencia para propietarios en ${esc(loc.countyName)}.`
    : `The issues we coordinate most often for ${esc(loc.countyName)} property owners.`;
  const links = VIOLATIONS
    .map((v) => `<a href="${base}/${loc.slug}/${v.slug}">${esc(v[L.code].label)} ${es ? 'en' : 'in'} ${esc(loc.cityName)} →</a>`)
    .join('');
  return `
<section class="block alt">
  <div class="wrap">
    <h2 class="sec serif" style="font-size:22px">${title}</h2>
    <p style="color:var(--muted);margin-top:6px;font-size:14px">${sub}</p>
    <div class="links">${links}</div>
  </div>
</section>`;
}

// ---------------------------------------------------------------------------
// Citation page - /violations/<location-slug>/<citation-slug>. Breadcrumb links
// back to the parent city page (link equity); lead form + tool handoff carry
// parentLocation + citationCode so sales sees "Lead Source Area | Violation".
// ---------------------------------------------------------------------------
function violationPage(loc, v, L, all) {
  const es = L.code === 'es';
  const vd = v[L.code];
  const selfUrl = `https://palma.llc/${es ? 'es/' : ''}violations/${loc.slug}/${v.slug}`;
  const enUrl = `https://palma.llc/violations/${loc.slug}/${v.slug}`;
  const esUrl = `https://palma.llc/es/violations/${loc.slug}/${v.slug}`;
  const cityPath = `${es ? '/es' : ''}/locations/${loc.slug}`;
  const areasPath = `${es ? '/es' : ''}/locations`;
  const toggleHref = `/${es ? '' : 'es/'}violations/${loc.slug}/${v.slug}`;
  const toggleLabel = es ? 'EN' : 'ES';
  const vBase = es ? '/es/violations' : '/violations';

  const title = es
    ? `${vd.label} en ${loc.cityName}, FL | Palma`
    : `${vd.label} in ${loc.cityName}, FL | Palma`;
  const metaDesc = es
    ? `¿Tienes ${vd.label.toLowerCase()} en ${loc.cityName}, ${loc.countyName}? Palma coordina la resolución con profesionales con licencia en Florida, de la primera llamada a la aprobación final. Consulta gratis: ${PHONE}.`
    : `Dealing with ${vd.label.toLowerCase()} in ${loc.cityName}, ${loc.countyName}? Palma coordinates the fix through licensed Florida pros, first call to final sign-off. Free check: ${PHONE}.`;
  const h1 = es
    ? `${esc(vd.label)}<br><i>en ${esc(loc.cityName)}, ${esc(loc.countyName)}.</i>`
    : `${esc(vd.label)}<br><i>in ${esc(loc.cityName)}, ${esc(loc.countyName)}.</i>`;

  // Breadcrumb - the crawlable link back to the city page (link equity).
  const crumb = es
    ? `<a href="/es">Inicio</a> / <a href="${areasPath}">Áreas de servicio</a> / <a href="${cityPath}">${esc(loc.cityName)}</a> / <span>${esc(vd.label)}</span>`
    : `<a href="/">Home</a> / <a href="${areasPath}">Service areas</a> / <a href="${cityPath}">${esc(loc.cityName)}</a> / <span>${esc(vd.label)}</span>`;

  const lead = es
    ? `Si tu propiedad en ${esc(loc.cityName)} tiene ${esc(vd.what)}, Palma Building Solutions ayuda a coordinar la solución: extraemos el registro de ${esc(loc.countyName)}, confirmamos el problema exacto y coordinamos ${esc(vd.fix)}, a través de una red de ingenieros y contratistas con licencia en Florida.`
    : `If your ${esc(loc.cityName)} property has ${esc(vd.what)}, Palma Building Solutions helps coordinate the fix: we pull the ${esc(loc.countyName)} record, confirm exactly what you're dealing with, and coordinate ${esc(vd.fix)}, through a network of Florida-licensed engineers and contractors.`;

  const howTitle = es ? `Cómo Palma coordina <i>${esc(vd.label.toLowerCase())}</i> en ${esc(loc.cityName)}` : `How Palma coordinates <i>${esc(vd.label.toLowerCase())}</i> in ${esc(loc.cityName)}`;
  const howBody = es
    ? `La mayoría del trabajo en ${esc(loc.countyName)} se tramita a través de ${esc(loc.buildingDeptName)}, aunque las ciudades incorporadas suelen usar sus propios portales. ${esc(L.localNote(loc))}`
    : `Most ${esc(loc.countyName)} work runs through the ${esc(loc.buildingDeptName)}, though incorporated cities often permit on their own portals. ${esc(L.localNote(loc))}`;

  const siblingTitle = es ? `Otros problemas que coordinamos en <i>${esc(loc.cityName)}</i>` : `Other issues we coordinate in <i>${esc(loc.cityName)}</i>`;
  const siblings = VIOLATIONS.filter((x) => x.slug !== v.slug)
    .map((x) => `<a href="${vBase}/${loc.slug}/${x.slug}">${esc(x[L.code].label)} ${es ? 'en' : 'in'} ${esc(loc.cityName)} →</a>`)
    .join('');
  const backToCity = es ? `← Volver a ${esc(loc.cityName)}` : `← Back to ${esc(loc.cityName)}`;

  const faq = [
    {
      q: es ? `¿Cómo resuelvo ${vd.label.toLowerCase()} en ${loc.cityName}?` : `How do I resolve ${vd.label.toLowerCase()} in ${loc.cityName}?`,
      a: es
        ? `Palma extrae el registro de ${loc.countyName}, confirma el problema exacto y coordina la solución, ${vd.fix}, con profesionales con licencia en Florida, de la primera llamada a la aprobación final. Empieza con una consulta gratuita de la propiedad.`
        : `Palma pulls the ${loc.countyName} record, confirms the exact issue, and coordinates the fix, ${vd.fix}, through licensed Florida pros, from first call to final sign-off. Start with a free property check.`,
    },
    {
      q: es ? '¿Palma es un contratista o ingeniero?' : 'Is Palma a contractor or engineer?',
      a: es
        ? 'No. Palma Building Solutions es una empresa de permisos y coordinación de proyectos. La ingeniería y la construcción las realiza una red de profesionales con licencia en Florida.'
        : 'No. Palma Building Solutions is a permitting and project-coordination company. The engineering and construction are performed by a vetted network of Florida-licensed professionals.',
    },
  ];
  const faqHtml = faqVisible(faq);
  const nearby = nearbyLocations(all, loc, 4);
  const nearbyCopy = nearby.map((l) =>
    `<a href="${locHref(L, l.slug)}">${es ? 'permisos en' : 'building permits in'} ${esc(l.cityName)}</a>`
  );
  const relatedSvc = es
    ? `<a href="${L.svcHref.permit}">permisos y trámites en Florida</a>, <a href="${L.svcHref.code}">resolución de violaciones de código</a>, <a href="${L.svcHref.dwg}">planos e ingeniería</a> e <a href="${L.svcHref.insp}">inspecciones y aprobación final</a>`
    : `<a href="${L.svcHref.permit}">Florida building permits and permit expediting</a>, <a href="${L.svcHref.code}">code violation removal</a>, <a href="${L.svcHref.dwg}">permit drawings and engineering</a>, and <a href="${L.svcHref.insp}">inspections and final sign-off</a>`;
  const inCopy = es
    ? `<p class="lead2 incopy">Este caso en ${esc(loc.cityName)} suele conectarse con ${relatedSvc}. Vuelve a <a href="${cityPath}">permisos y cumplimiento en ${esc(loc.cityName)}, ${esc(loc.countyName)}</a>, o revisa cobertura cercana en ${joinLinks(nearbyCopy).replace(/ and /g, ' y ')}.</p>`
    : `<p class="lead2 incopy">This ${esc(loc.cityName)} case often overlaps with ${relatedSvc}. Return to <a href="${cityPath}">building permits and compliance in ${esc(loc.cityName)}, ${esc(loc.countyName)}</a>, or review nearby coverage in ${joinLinks(nearbyCopy)}.</p>`;

  const ld = JSON.stringify([
    { '@context': 'https://schema.org', '@type': 'Service', serviceType: `${vd.label} resolution`,
      provider: { '@type': 'ProfessionalService', name: 'Palma Building Solutions', telephone: '+1-305-393-0690', url: 'https://palma.llc/' },
      areaServed: { '@type': 'City', name: loc.cityName }, description: metaDesc, url: selfUrl },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: es ? 'Inicio' : 'Home', item: es ? 'https://palma.llc/es' : 'https://palma.llc/' },
      { '@type': 'ListItem', position: 2, name: es ? 'Áreas de servicio' : 'Service areas', item: `https://palma.llc${areasPath}` },
      { '@type': 'ListItem', position: 3, name: loc.cityName, item: `https://palma.llc${cityPath}` },
      { '@type': 'ListItem', position: 4, name: vd.label, item: selfUrl },
    ] },
  ]);

  // Lead context baked into the message so sales sees the source + violation.
  const leadCtx = `Lead Source Area: ${loc.cityName} | Violation: ${vd.label}`;

  return `<!DOCTYPE html>
<html lang="${L.htmlLang}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(metaDesc)}" />
<link rel="canonical" href="${selfUrl}" />
<link rel="alternate" hreflang="en" href="${enUrl}" />
<link rel="alternate" hreflang="es" href="${esUrl}" />
<link rel="alternate" hreflang="x-default" href="${enUrl}" />
<meta name="theme-color" content="#f6f2e9" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<script async src="https://www.googletagmanager.com/gtag/js?id=${GA_ID}"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_ID}');window.track=function(n,p){try{gtag('event',n,p||{});}catch(e){}};</script>
<meta property="og:type" content="website" />
<meta property="og:url" content="${selfUrl}" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(metaDesc)}" />
<meta property="og:image" content="${OG_IMAGE}" />
<script type="application/ld+json">${ld}</script>
<link rel="stylesheet" href="/svc.css" />
<style>
  .lookup{background:var(--ink2);color:var(--paper);border-radius:14px;padding:24px 26px;margin-top:24px;max-width:820px}
  .lookup .lab{color:#e7b9a6;font-size:12px;letter-spacing:.16em;font-weight:700;text-transform:uppercase}
  .lookup b{display:block;font-family:"Fraunces",Georgia,serif;font-weight:500;color:#fff;font-size:20px;margin:9px 0 6px}
  .lookup p{color:#c9c1b1;font-size:14px;line-height:1.55;margin:0 0 14px;max-width:640px}
  .lookup .row{display:flex;gap:10px;flex-wrap:wrap}
  .lookup input{flex:1;min-width:220px;background:#322d22;border:1px solid #4a4435;color:#fff;border-radius:8px;padding:12px 13px;font-size:15px}
  .lookup input::placeholder{color:#9a9486}
  .lookup button{background:var(--accent);color:#fff;font-weight:600;border:0;border-radius:8px;padding:12px 20px;font-size:15px;cursor:pointer}
  .lookup button:hover{background:var(--accent2)}
  .lookup .fine{color:#9a9486;font-size:12.5px;margin-top:11px}
</style>
</head>
<body>
<nav>
  <a class="brand" href="${L.nav.brandHref}"><span class="mark">▲</span><b>PALMA</b><span>BUILDING SOLUTIONS</span></a>
  <div class="navlinks"><a href="${L.nav.s[0]}">${L.nav.s[1]}</a><a href="${areasPath}">${es ? 'Áreas' : 'Areas'}</a><a href="#estimate">${L.nav.c[1]}</a><a href="${toggleHref}" title="${es ? 'English' : 'Español'}">${toggleLabel}</a><a class="navcta" href="tel:${PHONE_TEL}">${PHONE}</a></div>
</nav>

<div class="wrap crumbwrap">
  <nav class="breadcrumb" aria-label="Breadcrumb">${crumb}</nav>
</div>

<header class="hero" style="padding-top:8px">
  <div class="wrap">
    <span class="eyebrow">● ${esc(vd.tag)} · ${esc(loc.cityName).toUpperCase()}</span>
    <h1 class="serif">${h1}</h1>
    <p class="lead">${lead}</p>
    <div class="btns"><a class="btn solid" href="#estimate">${L.btnEstimate}</a><a class="btn ghost" href="tel:${PHONE_TEL}">${L.btnCall}</a></div>

    <div class="lookup">
      <span class="lab">${esc(L.toolLab)}</span>
      <b>${es ? `Mira qué hay registrado para tu propiedad en ${esc(loc.cityName)}.` : `See what's on record for your ${esc(loc.cityName)} property.`}</b>
      <p>${es ? `Ingresa la dirección. Extraemos los registros de propiedad y permisos de ${esc(loc.countyName)} y detectamos trabajo sin permiso en segundos.` : `Enter the address. We pull ${esc(loc.countyName)} property and permit records and flag unpermitted work in seconds.`}</p>
      <div class="row">
        <input id="taddr" placeholder="${es ? `Ingresa una dirección o folio en ${esc(loc.cityName)}` : `Enter ${article(loc.cityName)} ${esc(loc.cityName)} property address or folio`}" aria-label="${esc(loc.cityName)}" />
        <button id="trun" type="button">${L.toolBtn}</button>
      </div>
      <div class="fine">${L.toolFine}</div>
    </div>
  </div>
</header>

<section class="block">
  <div class="wrap">
    <h2 class="sec serif">${howTitle}</h2>
    ${ahjParas(loc, L) || `<p class="lead2" style="max-width:760px">${howBody}</p>`}
    ${inCopy}
    <ul class="handle">${L.handleItems(loc).map((i) => `<li>${i}</li>`).join('')}</ul>
  </div>
</section>

<section class="block alt">
  <div class="wrap">
    <h2 class="sec serif">${es ? 'Preguntas' : 'Questions'} <i>${es ? 'frecuentes' : 'answered'}</i></h2>
    <div class="faq">${faqHtml}</div>
  </div>
</section>
${codeAndNews(loc, L)}
<section class="block" id="estimate">
  <div class="wrap">
    <span class="eyebrow">${L.estimateEyebrow}</span>
    <h2 class="sec serif">${es ? `Empieza tu proyecto en <i>${esc(loc.cityName)}</i>` : `Start your <i>${esc(loc.cityName)}</i>`}</h2>
    <p class="lead">${L.estimateLead}</p>
    <form class="lf" id="leadform" novalidate>
      <div class="two"><input id="lf-name" placeholder="${esc(L.form.name)}" autocomplete="name"><input id="lf-phone" type="tel" placeholder="${esc(L.form.phone)}" autocomplete="tel"></div>
      <div class="two"><input id="lf-email" type="email" placeholder="${esc(L.form.email)}" autocomplete="email"><input id="lf-addr" placeholder="${esc(L.form.addr)}" autocomplete="street-address"></div>
      <textarea id="lf-msg" placeholder="${esc(L.form.msg)}"></textarea>
      <button class="submit" id="lf-submit" type="submit">${esc(L.form.submit)}</button>
      <div class="status" id="lf-status" role="status"></div>
    </form>
  </div>
</section>

<section class="block alt">
  <div class="wrap">
    <h2 class="sec serif" style="font-size:22px">${siblingTitle}</h2>
    <div class="links">${siblings}</div>
    <div style="margin-top:16px"><a href="${cityPath}" style="color:var(--gold);font-weight:600">${backToCity}</a></div>
  </div>
</section>

<footer>
  <div class="wrap">
    ${L.footer}
  </div>
</footer>

<script>
(function(){
  var btn=document.getElementById("trun"),addr=document.getElementById("taddr");
  if(btn&&addr){
    var go=function(){var a=encodeURIComponent((addr.value||"").trim());if(window.track)track("tool_open",{page:"${loc.slug}",violation:"${v.slug}",lang:"${L.code}",has_address:!!a});window.open("https://permit-check-mvp.vercel.app/"+(a?("?address="+a+"&src=${loc.slug}&v=${v.slug}"):("?src=${loc.slug}&v=${v.slug}")),"_blank");};
    btn.onclick=go;addr.addEventListener("keydown",function(e){if(e.key==="Enter")go();});
  }
  document.addEventListener("click",function(e){if(!e.target.closest)return;var t=e.target.closest('a[href^="tel:"]');if(t&&window.track)track("phone_click");});
  var lf=document.getElementById("leadform"); if(!lf)return;
  lf.addEventListener("submit",function(e){
    e.preventDefault();
    var v=function(id){return (document.getElementById(id).value||"").trim();};
    var name=v("lf-name"),phone=v("lf-phone"),email=v("lf-email"),ad=v("lf-addr"),msg=v("lf-msg");
    var st=document.getElementById("lf-status"),sb=document.getElementById("lf-submit");
    st.className="status";st.textContent="";
    if(!name||!phone||!/.+@.+\\..+/.test(email)){st.className="status err";st.textContent=${JSON.stringify(L.form.invalid)};return;}
    var body={name:name,email:email,message:"[${L.form.tag}]\\n${leadCtx}\\nPhone: "+phone+"\\nAddress: "+(ad||"-")+"\\n\\n"+(msg||"-")};
    sb.disabled=true;sb.textContent=${JSON.stringify(L.form.sending)};
    fetch("/api/support",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})
      .then(function(r){return r.json().then(function(j){return {ok:r.ok,j:j};});})
      .then(function(res){if(res.ok){if(window.track)track("generate_lead",{page:"${loc.slug}",violation:"${v.slug}",lang:"${L.code}"});lf.reset();st.className="status ok";st.textContent=${JSON.stringify(L.form.ok)};}else{st.className="status err";st.textContent=(res.j&&res.j.message)||${JSON.stringify(L.form.gerr)};}})
      .catch(function(){st.className="status err";st.textContent=${JSON.stringify(L.form.nerr)};})
      .finally(function(){sb.disabled=false;sb.textContent=${JSON.stringify(L.form.submit)};});
  });
})();
</script>
</body>
</html>
`;
}

// ---------------------------------------------------------------------------
// Enrichment sections - real, sourced local code references and local news.
// Both are OPTIONAL per city (data lives in locations.json as `codeRefs` and
// `news`); a city with no research data yet simply renders neither section, so
// this rolls out incrementally without breaking any page. External links are
// rel="nofollow" so equity stays on Palma pages.
// ---------------------------------------------------------------------------
function codeAndNews(loc, L) {
  const es = L.code === 'es';
  let out = '';
  if (Array.isArray(loc.codeRefs) && loc.codeRefs.length) {
    const title = es ? `Códigos y recursos de permisos en <i>${esc(loc.cityName)}</i>` : `Local code &amp; permitting references in <i>${esc(loc.cityName)}</i>`;
    const sub = es ? `Enlaces oficiales para verificar los requisitos de ${esc(loc.countyName)} por tu cuenta.` : `Official links to verify ${esc(loc.countyName)} requirements yourself.`;
    const links = loc.codeRefs.map((r) => `<a href="${esc(r.url)}" target="_blank" rel="noopener nofollow">${esc(r.label)} →</a>`).join('');
    out += `
<section class="block">
  <div class="wrap">
    <h2 class="sec serif" style="font-size:22px">${title}</h2>
    <p style="color:var(--muted);margin-top:6px;font-size:14px">${sub}</p>
    <div class="links">${links}</div>
  </div>
</section>`;
  }
  if (Array.isArray(loc.news) && loc.news.length) {
    const title = es ? `Noticias de permisos y desarrollo` : `Permitting &amp; development news`;
    const sub = es ? `Contexto local reciente sobre permisos y crecimiento en ${esc(loc.countyName)}.` : `Recent local context on permitting and growth in ${esc(loc.countyName)}.`;
    const items = loc.news.map((n) => `<li><a href="${esc(n.url)}" target="_blank" rel="noopener nofollow" style="color:var(--accent);font-weight:600">${esc(n.title)}</a> <span style="color:var(--muted)">- ${esc(n.source)}${n.date ? `, ${esc(n.date)}` : ''}</span></li>`).join('');
    out += `
<section class="block alt">
  <div class="wrap">
    <h2 class="sec serif" style="font-size:22px">${title}</h2>
    <p style="color:var(--muted);margin-top:6px;font-size:14px">${sub}</p>
    <ul class="handle" style="margin-top:16px">${items}</ul>
  </div>
</section>`;
  }
  return out;
}

// AHJ verbiage - a paragraph or two of real, jurisdiction-specific permitting
// context (the Authority Having Jurisdiction). Optional per city via `ahjInfo`
// / `ahjInfoEs` (array of paragraph strings). Shared across that city's pages
// since it describes the AHJ, not a single violation.
function ahjParas(loc, L) {
  const arr = L.code === 'es' ? loc.ahjInfoEs : loc.ahjInfo;
  if (!Array.isArray(arr) || !arr.length) return null;
  return arr.map((p) => `<p class="lead2" style="max-width:820px;margin-top:14px">${esc(p)}</p>`).join('');
}
function ahjSection(loc, L) {
  const paras = ahjParas(loc, L);
  if (!paras) return '';
  const es = L.code === 'es';
  const title = es ? `Permisos en <i>${esc(loc.cityName)}</i>` : `Permitting in <i>${esc(loc.cityName)}</i>`;
  return `
<section class="block">
  <div class="wrap">
    <h2 class="sec serif" style="font-size:22px">${title}</h2>
    ${paras}
  </div>
</section>`;
}

// ---- run ----
const locations = JSON.parse(readFileSync(DATA, 'utf8'));
let total = 0;
let violTotal = 0;
for (const code of ['en', 'es']) {
  const L = pack(code);
  const outDir = resolve(ROOT, L.outDir);
  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
  for (const loc of locations) {
    const html = page(loc, locations, L);
    const leak = html.match(/\{\{[^}]+\}\}/);
    if (leak) { console.error(`LEAK ${code}/${loc.slug}: ${leak[0]}`); process.exit(1); }
    writeFileSync(resolve(outDir, `${loc.slug}.html`), html);
    total++;
  }
  writeFileSync(resolve(outDir, 'index.html'), hubPage(locations, L));

  // Citation pages: violations/<location>/<citation>.html
  const vBaseDir = resolve(ROOT, code === 'es' ? 'es/violations' : 'violations');
  for (const loc of locations) {
    const locDir = resolve(vBaseDir, loc.slug);
    if (!existsSync(locDir)) mkdirSync(locDir, { recursive: true });
    for (const v of VIOLATIONS) {
      const html = violationPage(loc, v, L, locations);
      const leak = html.match(/\{\{[^}]+\}\}/);
      if (leak) { console.error(`LEAK ${code}/${loc.slug}/${v.slug}: ${leak[0]}`); process.exit(1); }
      writeFileSync(resolve(locDir, `${v.slug}.html`), html);
      violTotal++;
    }
  }
}
console.log(`Generated ${total} location pages + ${violTotal} citation pages (EN+ES) + 2 hubs.`);

if (process.argv.includes('--wizard')) {
  const arr = locations.map((l) => ({ c: l.cityName, k: l.countyName, s: l.slug }));
  console.log('\n--- WIZARD REGION ARRAY (paste as LOCATIONS) ---');
  console.log('var LOCATIONS=' + JSON.stringify(arr) + ';');
}

if (process.argv.includes('--links')) {
  console.log('\n--- SITEMAP LINES (EN + ES) ---');
  const lines = [];
  lines.push('  <url><loc>https://palma.llc/locations</loc><priority>0.8</priority></url>');
  lines.push('  <url><loc>https://palma.llc/es/locations</loc><priority>0.7</priority></url>');
  for (const l of locations) lines.push(`  <url><loc>https://palma.llc/locations/${l.slug}</loc><priority>0.8</priority></url>`);
  for (const l of locations) lines.push(`  <url><loc>https://palma.llc/es/locations/${l.slug}</loc><priority>0.7</priority></url>`);
  for (const l of locations) for (const v of VIOLATIONS) lines.push(`  <url><loc>https://palma.llc/violations/${l.slug}/${v.slug}</loc><priority>0.7</priority></url>`);
  for (const l of locations) for (const v of VIOLATIONS) lines.push(`  <url><loc>https://palma.llc/es/violations/${l.slug}/${v.slug}</loc><priority>0.6</priority></url>`);
  console.log(lines.join('\n'));
}
