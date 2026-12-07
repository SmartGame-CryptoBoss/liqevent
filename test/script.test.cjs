const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function fixture(fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, channel: 'telegram' }) }),
  { landingFormat = 'Інший формат', initialFormat = landingFormat, entryAnchor = false, hash = '', mobileBar = false } = {}) {
  const events = [], pixels = [], observers = [], scripts = [], posts = [], windowHandlers = {}, documentHandlers = {};
  const frameCallbacks = [], scrolls = [], focusCalls = [];
  const element = (extra = {}) => {
    const attributes = {}, handlers = {}, listeners = {}, classes = new Set();
    return {
      attributes, handlers, dataset: {}, textContent: '',
      classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c), toggle: c => classes.has(c) ? (classes.delete(c), false) : (classes.add(c), true) },
      addEventListener(name, fn) {
        (listeners[name] ||= []).push(fn);
        handlers[name] = (event = {}) => {
          const enriched = { currentTarget: this, preventDefault() {}, ...event };
          const results = listeners[name].map(listener => listener(enriched));
          return results.length === 1 ? results[0] : results;
        };
      },
      setAttribute: (name, value) => { attributes[name] = value; },
      getAttribute: name => attributes[name], removeAttribute: name => { delete attributes[name]; },
      querySelectorAll: () => [], focus() {}, scrollIntoView() {}, remove() {},
      ...extra
    };
  };
  const values = { client_name: 'TEST', phone_or_telegram: '@test_liqevent', event_type: initialFormat, privacy_consent: 'Погоджено' };
  const fields = Object.keys(values).map(name => {
    const field = element({ name, checkValidity: () => Boolean(values[name]), matches: () => false });
    Object.defineProperty(field, 'value', { get: () => values[name] });
    return field;
  });
  const format = element({
    name: 'event_type',
    options: ['', 'Корпоратив', 'Тімбілдинг', 'Конференція', 'Корпоративні подарунки', 'Community event', 'Інший формат']
      .map(value => ({ value, defaultSelected: value === landingFormat }))
  });
  Object.defineProperty(format, 'value', { get: () => values.event_type, set: value => { values.event_type = value; } });
  const label = element({ textContent: 'Надіслати заявку' });
  const button = element({ querySelector: () => label });
  const form = element({
    values,
    getBoundingClientRect: () => ({ top: 500 }),
    querySelectorAll: s => s === '[required]' ? fields : [],
    querySelector: s => s === '#lead-form-gifts' ? (entryAnchor ? element() : null)
      : s === '[name="phone_or_telegram"]' ? fields[1] : s === 'select[name="event_type"]' ? format : button,
    reset: () => { Object.keys(values).forEach(k => { values[k] = k === 'event_type' ? landingFormat : ''; }); }
  });
  const status = element(), intro = element({ focus: (options) => focusCalls.push(options) }), contact = element(), widget = element();
  const quickActions = mobileBar ? element({ contains: (target) => Boolean(target.inQuickActions), getBoundingClientRect: () => ({ top: 500, height: 60 }) }) : null;
  const hero = element({ href: 'https://liqevent.com/?utm_source=meta#lead-form', textContent: 'CTA', dataset: { track: 'lead_cta_click', trackLocation: 'hero' } });
  hero.setAttribute('href', '#lead-form');
  const pricing = element({ href: hero.href, textContent: 'Pricing', dataset: { track: 'pricing_cta', trackLocation: 'pricing', leadCta: 'true' } });
  pricing.setAttribute('href', '#lead-form');
  const ctas = ['Корпоратив', 'Конференція', 'Корпоративні подарунки'].map((eventFormat, i) => {
    const link = element({href: hero.href, textContent: eventFormat, dataset: { track: 'lead_cta_click', trackLocation: `service_${i}`, eventFormat }});
    link.setAttribute('href', '#lead-form');
    return link;
  });
  const channelLinks = [
    ['phone_click', 'tel:+380000000000'],
    ['telegram_click', 'https://t.me/public_business'],
    ['email_click', 'mailto:business@example.invalid']
  ].map(([track, href]) => element({ href, textContent: track, dataset: { track, trackLocation: 'test_contact' } }));
  const window = { LIQEVENT_CONFIG: { leadEndpoint: 'https://example.test/leads', turnstileSiteKey: 'test-key' },
    gtag: (...args) => events.push(args), fbq: (...args) => pixels.push(args), dataLayer: [],
    addEventListener(name, fn) { windowHandlers[name] = fn; }, setTimeout() {}, requestAnimationFrame(fn) { frameCallbacks.push(fn); }, scrollY: 0, innerHeight: 568,
    scrollTo: (options) => scrolls.push(options.top),
    location: { hash }, history: { state: null, pushState() {} }
  };
  class Observer {
    constructor(callback, options) { this.callback = callback; this.options = options; this.connected = true; observers.push(this); }
    observe(target) { this.target = target; }
    unobserve() {} disconnect() { this.connected = false; }
    visible(ratio = 1) { if (this.connected) this.callback([{ isIntersecting: true, intersectionRatio: ratio }]); }
  }
  window.IntersectionObserver = Observer;
  const document = {
    querySelector: s => ({ '#lead-form': form, '#form-status': status, '#form-intro': intro, '#contact': contact, '#turnstile-widget': widget, '.quick-actions': quickActions })[s] || null,
    querySelectorAll: s => s === '[data-track]' ? [hero, pricing, ...ctas, ...channelLinks]
      : s === 'a[href="#lead-form"]' ? [hero, pricing, ...ctas] : [],
    body: element(), documentElement: { style: {} }, addEventListener(name, fn) { documentHandlers[name] = fn; },
    createElement: () => element(), head: { appendChild: script => scripts.push(script) }
  };
  const context = { window, document, IntersectionObserver: Observer,
    FormData: class { constructor(f) { this.f = f; } get(name) { return this.f.values[name] || ''; } },
    fetch: async (...args) => { posts.push(args); return fetchImpl(...args); }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'script.js'), 'utf8'), context);
  const verify = () => {
    window.turnstile = { render: (_, options) => { options.callback('verified-token'); return 'widget'; }, reset() {} };
    hero.handlers.click();
  };
  const submit = () => form.handlers.submit({ preventDefault() {} });
  const count = name => events.filter(e => e[0] === 'event' && e[1] === name).length;
  const leadCount = () => pixels.filter(e => e[0] === 'track' && e[1] === 'Lead').length;
  const runFrames = () => { for (const fn of frameCallbacks.splice(0)) fn(); };
  return { events, pixels, observers, scripts, posts, form, status, hero, pricing, ctas, channelLinks, values, fields, format, verify, submit, count, leadCount, window, windowHandlers, document, documentHandlers, intro, runFrames, scrolls, focusCalls };
}

test('keyboard CTA focuses only the introduction while pointer and synthetic clicks keep focus', () => {
  for (const [click, focuses] of [[{isTrusted:true, detail:0},1], [{isTrusted:true, detail:1},0], [{isTrusted:false, detail:0},0]]) {
    const f = fixture();
    assert.equal(f.intro.getAttribute('tabindex'), '-1');
    f.hero.handlers.click(click);
    f.runFrames();
    assert.deepEqual(f.scrolls, [488]);
    assert.equal(f.focusCalls.length, focuses);
    if (focuses) assert.equal(f.focusCalls[0].preventScroll, true);
    assert.equal(f.count('lead_cta_click'), 1);
    assert.equal(f.count('form_start'), 0);
    assert.equal(f.posts.length, 0);
  }
});

test('active controls behind the mobile bar are revealed without focusing or dispatching events', () => {
  const f = fixture(undefined, { mobileBar: true });
  const target = { getBoundingClientRect: () => ({top:497,bottom:554,height:57}) };
  f.document.activeElement = target;
  f.documentHandlers.focusin({target}); f.runFrames();
  assert.deepEqual(f.scrolls, [62]);
  for (const other of [{ ...target, inQuickActions: true }, {getBoundingClientRect: () => ({top:320,bottom:380,height:60})}]) {
    f.document.activeElement = other;
    f.documentHandlers.focusin({target:other}); f.runFrames();
  }
  f.documentHandlers.focusin({target}); f.runFrames();
  assert.deepEqual(f.scrolls, [62]);
  assert.equal(f.focusCalls.length, 0);
  assert.equal(f.count('form_start'), 0);
});

test('trusted static Gifts alias silently selects a format, not attribution or a conversion', () => {
  const f = fixture(undefined, {landingFormat: '', entryAnchor: true, hash: '#lead-form-gifts'});
  assert.equal(f.format.value, 'Корпоративні подарунки');
  assert.equal(f.events.length, 0);
  assert.equal(f.pixels.length, 0);
  assert.equal(f.posts.length, 0);
  f.format.value = 'Конференція';
  f.format.handlers.change({ isTrusted: true });
  f.windowHandlers.hashchange();
  assert.equal(f.format.value, 'Конференція');
});

test('Partnership, unknown and non-home entry do not preselect Gifts', () => {
  for (const [hash, entryAnchor] of [['#lead-form-partnership', true],
    ['#lead-form-gifts&format=example', true], ['#lead-form-gifts', false]]) {
    const f = fixture(undefined, {landingFormat: '', entryAnchor, hash});
    assert.equal(f.format.value, '');
    assert.equal(f.count('form_start'), 0);
  }
});
test('form view is once per page, first input is once, and verification waits for form intent', () => {
  const f = fixture();
  assert.equal(f.scripts.length, 0);
  f.observers.find(o => o.options.threshold?.[0] === 0.5).visible(0.4);
  assert.equal(f.count('form_view'), 0);
  const view = f.observers.find(o => o.options.threshold?.[0] === 0.5);
  view.visible(); view.visible();
  assert.equal(f.count('form_view'), 1);
  f.form.handlers.input({ target: f.fields[0] }); f.form.handlers.input({ target: f.fields[1] });
  assert.equal(f.count('form_start'), 1);
  f.hero.handlers.click(); f.hero.handlers.click();
  assert.equal(f.scripts.length, 1);
});

test('invalid form and missing Turnstile cannot send a request or Lead', async () => {
  const f = fixture(); f.values.client_name = '';
  await f.submit(); assert.equal(f.count('form_submit_attempt'), 1); assert.equal(f.count('form_validation_error'), 1);
  f.values.client_name = 'TEST'; await f.submit();
  assert.equal(f.posts.length, 0); assert.equal(f.leadCount(), 0); assert.equal(f.count('generate_lead'), 0);
});

test('one accepted backend delivery sends one Lead; double submit while pending is ignored', async () => {
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const f = fixture(() => pending); f.verify();
  const first = f.submit(); await f.submit();
  assert.equal(f.posts.length, 1); assert.equal(f.count('form_submit_attempt'), 1); assert.equal(f.leadCount(), 0);
  finish({ ok: true, status: 200, json: async () => ({ ok: true, channel: 'telegram' }) });
  await first;
  assert.equal(f.count('generate_lead'), 1); assert.equal(f.leadCount(), 1);
  assert.equal(f.window.dataLayer.filter(e => e.event === 'lead_success').length, 1);
  assert.match(f.status.textContent, /Заявку отримано/);
  const params = f.events.find(e => e[1] === 'generate_lead')[2];
  assert.equal(params.delivery_channel, 'telegram');
  assert.equal(JSON.stringify(f.events).includes('@test_liqevent'), false);
});

for (const [name, response] of [
  ['delivery failure', { ok: false, status: 502, json: async () => ({ ok: false, code: 'delivery_failed' }) }],
  ['ambiguous 200', { ok: true, status: 200, json: async () => null }],
  ['rejected 200', { ok: true, status: 200, json: async () => ({ ok: false }) }]
]) {
  test(`${name} sends error and no successful conversion`, async () => {
    const f = fixture(async () => response); f.verify(); await f.submit();
    assert.equal(f.count('form_submit_error'), 1); assert.equal(f.count('generate_lead'), 0); assert.equal(f.leadCount(), 0);
  });
}

test('Formspree confirmation uses the same single-success path', async () => {
  const f = fixture(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, channel: 'formspree' }) }));
  f.verify(); await f.submit(); assert.equal(f.leadCount(), 1);
  assert.equal(f.events.find(e => e[1] === 'generate_lead')[2].delivery_channel, 'formspree');
});

test('pricing keeps its original event and counts one unified application CTA', () => {
  const f = fixture(); f.pricing.handlers.click();
  assert.equal(f.count('pricing_cta'), 1); assert.equal(f.count('lead_cta_click'), 1); assert.equal(f.leadCount(), 0);
});

test('home CTAs only preselect explicitly named formats and never start the form', () => {
  const f = fixture(undefined, { landingFormat: '' });
  f.hero.handlers.click();
  assert.equal(f.values.event_type, '');
  for (const [i, value] of ['Корпоратив', 'Конференція', 'Корпоративні подарунки'].entries()) {
    f.ctas[i].handlers.click();
    assert.equal(f.values.event_type, value);
  }
  f.hero.handlers.click();
  assert.equal(f.values.event_type, 'Корпоративні подарунки');
  assert.equal(f.count('lead_cta_click'), 5);
  assert.equal(f.count('form_start'), 0);
  assert.equal(f.count('generate_lead'), 0);
  assert.equal(f.leadCount(), 0);
});

test('a manual format stays selected for later CTAs and supplies only a single form_start', () => {
  const f = fixture(undefined, { landingFormat: 'Корпоратив' });
  f.ctas[2].handlers.click();
  f.format.value = 'Тімбілдинг';
  f.form.handlers.input({ target: f.fields[2], isTrusted: true });
  f.format.handlers.change({ isTrusted: true });
  f.ctas[1].handlers.click();
  f.hero.handlers.click();
  f.form.handlers.input({ target: f.fields[0], isTrusted: true });
  assert.equal(f.values.event_type, 'Тімбілдинг');
  assert.equal(f.count('form_start'), 1);
});

test('landing defaults are restored by a generic CTA, except for browser-restored user values', () => {
  for (const landingFormat of ['Корпоратив', 'Конференція']) {
    const f = fixture(undefined, { landingFormat });
    assert.equal(f.values.event_type, landingFormat);
    f.ctas[2].handlers.click();
    f.hero.handlers.click();
    assert.equal(f.values.event_type, landingFormat);
    assert.equal(f.count('form_start'), 0);
  }
  const f = fixture(undefined, { landingFormat: 'Корпоратив', initialFormat: 'Тімбілдинг' });
  f.ctas[2].handlers.click();
  assert.equal(f.values.event_type, 'Тімбілдинг');
});

test('synthetic input/change events do not count or freeze the selected format', () => {
  const f = fixture(undefined, { landingFormat: '' });
  f.form.handlers.input({ target: f.fields[2], isTrusted: false });
  f.format.handlers.change({ isTrusted: false });
  f.ctas[2].handlers.click();
  assert.equal(f.values.event_type, 'Корпоративні подарунки');
  assert.equal(f.count('form_start'), 0);
});

test('phone, Telegram and email clicks reach both trackers as contacts, not conversions', () => {
  const f = fixture();
  for (const link of f.channelLinks) {
    link.handlers.click({ preventDefault() { throw new Error('must preserve native navigation'); } });
    assert.equal(f.count(link.dataset.track), 1);
    assert.equal(f.pixels.filter(args => args[0] === 'trackCustom' && args[1] === link.dataset.track).length, 1);
    assert.equal(f.events.find(args => args[1] === link.dataset.track)[2].cta_location, 'test_contact');
  }
  assert.equal(f.leadCount(), 0);
  assert.equal(f.count('form_start'), 0);
  assert.equal(f.count('generate_lead'), 0);
  assert.equal(f.posts.length, 0);
});

test('gift choice and email enter the protected delivery payload but no personal email enters analytics', async () => {
  const f = fixture(undefined, { landingFormat: '' });
  f.ctas[2].handlers.click();
  f.values.phone_or_telegram = 'test@example.invalid';
  f.verify();
  await f.submit();
  const payload = JSON.parse(f.posts[0][1].body);
  assert.equal(payload.eventType, 'Корпоративні подарунки');
  assert.equal(payload.email, 'test@example.invalid');
  assert.equal(payload.phone, '');
  assert.equal(payload.telegram, '');
  assert.equal(f.values.event_type, '');
  for (const tracker of [f.events, f.pixels, f.window.dataLayer]) {
    assert.doesNotMatch(JSON.stringify(tracker), /test@example\.invalid/);
  }
});

test('invalid email cannot trigger a delivery or a conversion', async () => {
  const f = fixture();
  f.values.phone_or_telegram = 'owner@invalid';
  f.verify();
  await f.submit();
  assert.equal(f.posts.length, 0);
  assert.equal(f.count('form_validation_error'), 1);
  assert.equal(f.leadCount(), 0);
});

function assertIsolatedLeadDelivery(f, channel) {
  assert.equal(f.posts.length, 1);
  assert.match(f.status.className, /\bsuccess\b/);
  assert.match(f.status.textContent, /Заявку отримано/);
  assert.equal(f.form.querySelector('button[type="submit"]').getAttribute('disabled'), undefined);
  assert.equal(f.form.querySelector('button[type="submit"]').querySelector('.button-label').textContent, 'Надіслати заявку');
  for (const [method, event, params] of [...f.events, ...f.pixels]) {
    assert.notEqual(event, 'form_submit_error');
    if (event === 'generate_lead') {
      assert.equal(params.delivery_channel, channel);
      assert.equal(params.form_id, 'lead-form');
    }
  }
  for (const item of f.window.dataLayer) {
    assert.notEqual(item.event, 'form_submit_error');
    if (['generate_lead', 'lead_success'].includes(item.event)) {
      assert.equal(item.delivery_channel, channel);
      assert.equal(item.form_id, 'lead-form');
    }
  }
}

for (const stage of ['before', 'after']) {
  for (const sink of ['gtag', 'fbq', 'dataLayer']) {
    const channel = stage === 'before' ? 'telegram' : 'formspree';
    test(`${sink} throws ${stage} emit: ${channel} delivery succeeds without retrying a vendor`, async () => {
      const f = fixture(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, channel }) }));
      f.verify();
      const failedEvents = sink === 'gtag' ? ['form_submit_attempt', 'generate_lead'] :
        sink === 'fbq' ? ['form_submit_attempt', 'generate_lead', 'Lead'] :
          ['form_submit_attempt', 'generate_lead', 'lead_success'];
      const attempts = [];
      const original = sink === 'dataLayer' ? f.window.dataLayer.push : f.window[sink];
      function faulty(...args) {
        const event = sink === 'dataLayer' ? args[0].event : args[1];
        const shouldThrow = failedEvents.includes(event);
        if (shouldThrow) attempts.push(event);
        if (shouldThrow && stage === 'before') throw Error('test vendor failed before emit');
        const result = original.apply(this, args);
        if (shouldThrow) throw Error('test vendor emitted then failed');
        return result;
      }
      if (sink === 'dataLayer') {
        delete f.window.gtag;
        f.window.dataLayer.push = faulty;
      } else {
        f.window[sink] = faulty;
      }

      await f.submit();
      assertIsolatedLeadDelivery(f, channel);
      assert.deepEqual(attempts, failedEvents);
      for (const event of failedEvents) {
        const count = sink === 'gtag' ? f.count(event) :
          sink === 'fbq' ? f.pixels.filter(args => args[1] === event).length :
            f.window.dataLayer.filter(item => item.event === event).length;
        assert.equal(count, Number(stage === 'after'));
      }
      if (sink !== 'gtag' && sink !== 'dataLayer') assert.equal(f.count('generate_lead'), 1);
      if (sink !== 'fbq') {
        assert.equal(f.pixels.filter(args => args[0] === 'trackCustom' && args[1] === 'generate_lead').length, 1);
        assert.equal(f.leadCount(), 1);
      }
      if (sink !== 'dataLayer') {
        assert.equal(f.window.dataLayer.filter(item => item.event === 'lead_success').length, 1);
        assert.equal(f.window.dataLayer.filter(item => item.event === 'generate_lead').length, 0);
      }
      assert.doesNotMatch(JSON.stringify([f.events, f.pixels, f.window.dataLayer]), /@test_liqevent/);
    });
  }
}

test('absent analytics libraries still allow delivery and preserve the single dataLayer fallback', async () => {
  const f = fixture(); f.verify();
  delete f.window.gtag;
  delete f.window.fbq;
  delete f.window.dataLayer;
  await f.submit();
  assertIsolatedLeadDelivery(f, 'telegram');
  assert.deepEqual(Array.from(f.window.dataLayer, item => item.event), ['form_submit_attempt', 'generate_lead', 'lead_success']);
  assert.equal(f.leadCount(), 0);
});

test('submit is locked before analytics can synchronously dispatch a second submit', async () => {
  const f = fixture(); f.verify();
  const gtag = f.window.gtag;
  let reentered;
  f.window.gtag = (...args) => {
    gtag(...args);
    if (args[1] === 'form_submit_attempt' && !reentered) {
      reentered = true;
      reentered = f.submit();
    }
  };
  await f.submit();
  assert.ok(reentered);
  await reentered;
  assertIsolatedLeadDelivery(f, 'telegram');
  assert.equal(f.count('form_submit_attempt'), 1);
  assert.equal(f.count('generate_lead'), 1);
  assert.equal(f.window.dataLayer.filter(item => item.event === 'lead_success').length, 1);
  assert.equal(f.leadCount(), 1);
});

test('validation releases the submit lock and keeps attempt tracking unchanged', async () => {
  const f = fixture();
  f.verify();
  f.values.client_name = '';
  await f.submit();
  assert.equal(f.posts.length, 0);
  assert.equal(f.count('form_submit_attempt'), 1);
  assert.equal(f.count('form_validation_error'), 1);
  f.values.client_name = 'TEST';
  await f.submit();
  assertIsolatedLeadDelivery(f, 'telegram');
  assert.equal(f.count('form_submit_attempt'), 2);
  assert.equal(f.count('generate_lead'), 1);
  assert.equal(f.leadCount(), 1);
});

test('a Worker HTTP 502 still shows delivery failure when pre-submit and error analytics throw', async () => {
  const f = fixture(async () => ({ ok: false, status: 502, json: async () => ({ code: 'delivery_failed' }) }));
  f.verify();
  const attempts = [];
  f.window.gtag = (...args) => { attempts.push(['gtag', args[1]]); throw Error('test gtag failure'); };
  f.window.fbq = (...args) => { attempts.push(['fbq', args[1]]); throw Error('test fbq failure'); };
  await f.submit();
  assert.equal(f.posts.length, 1);
  assert.match(f.status.className, /\berror\b/);
  assert.match(f.status.textContent, /Не вдалося надіслати заявку/);
  assert.equal(f.form.querySelector('button[type="submit"]').getAttribute('disabled'), undefined);
  assert.deepEqual(attempts, [
    ['gtag', 'form_submit_attempt'], ['fbq', 'form_submit_attempt'],
    ['gtag', 'form_submit_error'], ['fbq', 'form_submit_error']
  ]);
  assert.equal(f.window.dataLayer.filter(item => item.event === 'lead_success').length, 0);
  assert.equal(f.leadCount(), 0);
});
