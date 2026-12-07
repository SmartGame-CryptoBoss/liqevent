(() => {
  'use strict';

  const config = window.LIQEVENT_CONFIG || {};
  const header = document.querySelector('.site-header');
  const menuBtn = document.querySelector('.menu-btn');
  const mobileMenu = document.querySelector('.mobile-menu');

  const safelyTrack = (send) => {
    try { send(); } catch (_) { /* Analytics must not interrupt lead delivery. */ }
  };

  const pushDataLayerEvent = (name, params = {}) => safelyTrack(() => {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event: name, ...params });
  });

  const trackMeta = (...args) => safelyTrack(() => {
    if (typeof window.fbq === 'function') window.fbq(...args);
  });

  const trackEvent = (name, params = {}) => {
    safelyTrack(() => {
      if (typeof window.gtag === 'function') {
        window.gtag('event', name, params);
      } else {
        pushDataLayerEvent(name, params);
      }
    });
    trackMeta('trackCustom', name, params);
  };

  window.addEventListener('scroll', () => {
    header?.classList.toggle('scrolled', window.scrollY > 35);
  }, { passive: true });

  const closeMenu = () => {
    menuBtn?.classList.remove('active');
    menuBtn?.setAttribute('aria-expanded', 'false');
    menuBtn?.setAttribute('aria-label', 'Відкрити меню');
    mobileMenu?.classList.remove('open');
    mobileMenu?.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('menu-open');
  };

  menuBtn?.addEventListener('click', () => {
    const open = menuBtn.classList.toggle('active');
    mobileMenu?.classList.toggle('open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.setAttribute('aria-label', open ? 'Закрити меню' : 'Відкрити меню');
    mobileMenu?.setAttribute('aria-hidden', String(!open));
    document.body.classList.toggle('menu-open', open);
  });
  mobileMenu?.querySelectorAll('a').forEach((link) => link.addEventListener('click', closeMenu));

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('in');
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -30px' });
    document.querySelectorAll('.reveal').forEach((element) => observer.observe(element));
  } else {
    document.querySelectorAll('.reveal').forEach((element) => element.classList.add('in'));
  }

  document.querySelectorAll('[data-config-link]').forEach((link) => {
    const url = String(config[link.dataset.configLink] || '').trim();
    if (!/^https?:\/\//i.test(url)) return;
    link.href = url;
    link.hidden = false;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  });

  document.querySelectorAll('[data-track]').forEach((element) => {
    element.addEventListener('click', () => {
      const context = {
        link_url: element.href || '',
        link_text: element.textContent.trim(),
        cta_location: element.dataset.trackLocation || undefined
      };
      trackEvent(element.dataset.track, context);
      // Preserve the historical pricing event while including this route in the CTA total.
      if (element.dataset.leadCta === 'true' && element.dataset.track !== 'lead_cta_click') {
        trackEvent('lead_cta_click', context);
      }
      if (element.getAttribute('href') === '#lead-form') loadTurnstile();
    });
  });

  const leadForm = document.querySelector('#lead-form');
  const formIntro = document.querySelector('#form-intro');
  const eventFormat = leadForm?.querySelector('select[name="event_type"]');
  const landingFormat = Array.from(eventFormat?.options || []).find((option) => option.defaultSelected)?.value || '';
  // A browser-restored choice and a visitor's later selection take precedence.
  let formatChosenManually = Boolean(eventFormat?.value && eventFormat.value !== landingFormat);
  eventFormat?.addEventListener('change', (event) => {
    if (event.isTrusted) formatChosenManually = true;
  });
  const applyCtaFormat = (link) => {
    if (!eventFormat || formatChosenManually) return;
    const value = link?.dataset.eventFormat || landingFormat;
    if (value && Array.from(eventFormat.options || []).some((option) => option.value === value && !option.disabled)) {
      // Assign the native select value silently. Do not dispatch input/change or focus it.
      eventFormat.value = value;
    }
  };
  // Static cross-page form entry. Only this exact fragment suggests a format.
  // It is a UI hint, not an acquisition source, and does not fire a CTA event.
  if (leadForm?.querySelector('#lead-form-gifts')) {
    const applyEntryFormat = () => {
      if (window.location.hash === '#lead-form-gifts') {
        applyCtaFormat({ dataset: { eventFormat: 'Корпоративні подарунки' } });
      }
    };
    applyEntryFormat();
    window.addEventListener('hashchange', applyEntryFormat);
  }
  // Use one deterministic landing position for each form CTA. Keyboard activation
  // transfers focus to the introduction; pointer activation never focuses a field.
  if (leadForm) {
    const keyboardDestination = formIntro || leadForm;
    keyboardDestination.setAttribute('tabindex', '-1');

    const scrollInstant = (top) => {
      const root = document.documentElement;
      const previousBehavior = root.style.scrollBehavior;
      root.style.scrollBehavior = 'auto';
      window.scrollTo({ top, behavior: 'auto' });
      root.style.scrollBehavior = previousBehavior;
    };

    const showLeadForm = (event) => {
      if (event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const fromKeyboard = event.isTrusted && event.detail === 0;
      applyCtaFormat(event.currentTarget);
      closeMenu();
      if (window.location.hash !== '#lead-form') {
        window.history.pushState(window.history.state, '', '#lead-form');
      }
      window.requestAnimationFrame(() => {
        const headerBottom = Math.max(0, header?.getBoundingClientRect().bottom || 0);
        const top = Math.max(0, window.scrollY + leadForm.getBoundingClientRect().top - headerBottom - 12);
        scrollInstant(top);
        if (fromKeyboard) keyboardDestination.focus({ preventScroll: true });
      });
    };
    document.querySelectorAll('a[href="#lead-form"]').forEach((link) => {
      link.addEventListener('click', showLeadForm);
    });

    const quickActions = document.querySelector('.quick-actions');
    if (quickActions) {
      // Native Tab scrolling can leave the focused control behind the fixed bar.
      // Keep the bar and its contact links available; reveal the control above it.
      document.addEventListener('focusin', ({ target }) => {
        if (quickActions.contains(target)) return;
        window.requestAnimationFrame(() => {
          if (document.activeElement !== target) return;
          const bar = quickActions.getBoundingClientRect();
          if (!bar.height || bar.top <= 0 || bar.top >= window.innerHeight) return;
          const control = target.getBoundingClientRect();
          if (!control.height || control.bottom <= bar.top - 8) return;
          const headerBottom = Math.max(0, header?.getBoundingClientRect().bottom || 0);
          const shift = Math.min(control.bottom - bar.top + 8, control.top - headerBottom - 8);
          if (shift > 0) scrollInstant(window.scrollY + shift);
        });
      });
    }
  }
  const contactSection = document.querySelector('#contact');
  const formStatus = document.querySelector('#form-status');
  const turnstileContainer = document.querySelector('#turnstile-widget');
  let formStarted = false;
  let isSubmitting = false;
  let turnstileWidgetId = null;
  let turnstileToken = '';

  const trackFormEvent = (name, params = {}) => trackEvent(name, {
    form_id: 'lead-form',
    funnel_version: 'p1_20261009',
    ...params
  });

  // Observe the form introduction, not a percentage of the entire tall form.
  if (formIntro && 'IntersectionObserver' in window) {
    const formObserver = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.5)) return;
      trackFormEvent('form_view');
      formObserver.disconnect();
    }, { threshold: [0.5] });
    formObserver.observe(formIntro);
  }

  if (contactSection) {
    if ('IntersectionObserver' in window) {
      const contactObserver = new IntersectionObserver((entries) => {
        const isVisible = entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.3);
        if (!isVisible) return;
        trackEvent('contact_view', { section_id: 'contact' });
        contactObserver.disconnect();
      }, { threshold: [0.3] });
      contactObserver.observe(contactSection);
    } else {
      trackEvent('contact_view', { section_id: 'contact' });
    }
  }

  const setStatus = (message, type = '') => {
    if (!formStatus) return;
    formStatus.textContent = message;
    formStatus.className = `form-status ${type}`.trim();
  };

  const validateForm = () => {
    if (!leadForm) return false;
    let firstInvalid = null;
    leadForm.querySelectorAll('[required]').forEach((field) => {
      const invalid = !field.checkValidity();
      field.setAttribute('aria-invalid', String(invalid));
      if (invalid && !firstInvalid) firstInvalid = field;
    });
    if (firstInvalid) {
      firstInvalid.focus();
      setStatus('Будь ласка, заповніть обов’язкові поля.', 'error');
      trackFormEvent('form_validation_error', { field: firstInvalid.name });
      return false;
    }

    const contactField = leadForm.querySelector('[name="phone_or_telegram"]');
    const contact = String(contactField?.value || '').trim();
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact);
    const isTelegram = /^@[a-zA-Z0-9_]{5,}$/.test(contact)
      || /^(?:https?:\/\/)?(?:t\.me|telegram\.me)\/[a-zA-Z0-9_]{5,}\/?$/i.test(contact);
    const isPhone = /^\+?[\d\s().-]{7,24}$/.test(contact) && /\d{7}/.test(contact.replace(/\D/g, ''));
    if (!isEmail && !isTelegram && !isPhone) {
      contactField?.setAttribute('aria-invalid', 'true');
      contactField?.focus();
      setStatus('Вкажіть коректний телефон, Telegram або email.', 'error');
      trackFormEvent('form_validation_error', { field: 'contact' });
      return false;
    }

    return true;
  };

  const isHttpUrl = (value) => /^https?:\/\//i.test(String(value || '').trim());

  const attributionSubmission = () => {
    try { return window.LIQEVENT_ATTRIBUTION?.submission() || { attribution_context: { schema_version: 1, status: 'capture_unavailable' } }; }
    catch { return { attribution_context: { schema_version: 1, status: 'capture_unavailable' } }; }
  };

  const buildLeadPayload = (formData) => {
    const contact = String(formData.get('phone_or_telegram') || '').trim();
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact);
    const isTelegram = /^@[a-zA-Z0-9_]{5,}$/.test(contact)
      || /^(?:https?:\/\/)?(?:t\.me|telegram\.me)\//i.test(contact);

    return {
      name: String(formData.get('client_name') || '').trim(),
      phone: !isEmail && !isTelegram ? contact : '',
      telegram: isTelegram ? contact : '',
      email: isEmail ? contact : '',
      company: String(formData.get('company') || '').trim(),
      eventType: String(formData.get('event_type') || '').trim(),
      guests: String(formData.get('guest_count') || '').trim(),
      date: String(formData.get('event_date') || '').trim(),
      budget: String(formData.get('budget') || '').trim(),
      message: String(formData.get('event_details') || '').trim(),
      privacyConsent: formData.get('privacy_consent') === 'Погоджено',
      website: String(formData.get('_gotcha') || '').trim(),
      ...attributionSubmission(),
      turnstileToken
    };
  };

  const postLeadJson = async (endpoint, payload) => {
    if (!isHttpUrl(endpoint)) throw new Error('Lead endpoint is not configured');

    let requestPayload = payload;
    try { requestPayload = window.LIQEVENT_ATTRIBUTION_API?.fitPayload(payload) || payload; } catch {}
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify(requestPayload),
      keepalive: true
    });

    const result = await response.json().catch(() => null);
    if (!response.ok) {
      const error = new Error(result?.error || `Lead endpoint returned ${response.status}`);
      error.status = response.status;
      error.code = result?.code || '';
      throw error;
    }
    if (result?.ok !== true || !['telegram', 'formspree'].includes(result.channel)) {
      const error = new Error('Lead endpoint did not confirm delivery');
      error.code = 'delivery_unconfirmed';
      error.status = response.status;
      throw error;
    }

    return result;
  };

  const resetTurnstile = () => {
    turnstileToken = '';
    if (turnstileWidgetId !== null && typeof window.turnstile?.reset === 'function') {
      window.turnstile.reset(turnstileWidgetId);
    }
  };

  const renderTurnstile = () => {
    const sitekey = String(config.turnstileSiteKey || '').trim();
    if (!turnstileContainer || !sitekey || sitekey === 'LIQEVENT_TURNSTILE_SITEKEY') {
      setStatus('Антиспам-захист тимчасово недоступний. Зв’яжіться з нами напряму.', 'error');
      return;
    }
    if (typeof window.turnstile?.render !== 'function') {
      window.setTimeout(renderTurnstile, 120);
      return;
    }
    if (turnstileWidgetId !== null) return;
    turnstileWidgetId = window.turnstile.render(turnstileContainer, {
      sitekey,
      action: 'lead_form',
      theme: 'light',
      size: 'flexible',
      callback: (token) => {
        turnstileToken = token;
        if (formStatus?.classList.contains('error')) setStatus('');
      },
      'expired-callback': () => {
        turnstileToken = '';
        setStatus('Антиспам-перевірка завершилася. Підтвердьте її ще раз.', 'error');
      },
      'error-callback': () => {
        turnstileToken = '';
        setStatus('Не вдалося виконати антиспам-перевірку. Оновіть сторінку або зв’яжіться з нами напряму.', 'error');
      }
    });
  };

  // Start anti-spam verification when the form is near or a visitor requests it.
  // The token is still mandatory in the browser and independently verified by the Worker.
  let turnstileLoading = false;
  const loadTurnstile = () => {
    if (typeof window.turnstile?.render === 'function') {
      renderTurnstile();
      return;
    }
    if (turnstileLoading) return;
    turnstileLoading = true;
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = renderTurnstile;
    script.onerror = () => {
      turnstileLoading = false;
      script.remove();
      setStatus('Не вдалося виконати антиспам-перевірку. Оновіть сторінку або зв’яжіться з нами напряму.', 'error');
    };
    document.head.appendChild(script);
  };

  if (leadForm && 'IntersectionObserver' in window) {
    const verificationObserver = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      loadTurnstile();
      verificationObserver.disconnect();
    }, { rootMargin: '600px 0px', threshold: 0 });
    verificationObserver.observe(leadForm);
  } else {
    loadTurnstile();
  }

  leadForm?.addEventListener('input', (event) => {
    if (event.isTrusted === false) return;
    if (!formStarted) {
      formStarted = true;
      trackFormEvent('form_start');
    }
    if (event.target.matches('[aria-invalid="true"]')) event.target.setAttribute('aria-invalid', 'false');
  }, { once: false });

  const submitLead = async () => {
    trackFormEvent('form_submit_attempt');
    setStatus('');
    if (!validateForm()) return;

    if (!turnstileToken) {
      setStatus('Підтвердьте антиспам-перевірку перед надсиланням.', 'error');
      turnstileContainer?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      trackFormEvent('form_validation_error', { field: 'turnstile' });
      return;
    }

    const formData = new FormData(leadForm);
    if (formData.get('_gotcha')) {
      resetTurnstile();
      return;
    }

    const endpoint = String(config.leadEndpoint || '').trim();
    if (!isHttpUrl(endpoint)) {
      setStatus('Не вдалося надіслати заявку. Спробуйте ще раз або зв’яжіться з нами напряму.', 'error');
      trackEvent('form_config_missing');
      trackFormEvent('form_submit_error', { error_code: 'form_config_missing', response_status: 0 });
      return;
    }

    const submitButton = leadForm.querySelector('button[type="submit"]');
    const buttonLabel = submitButton?.querySelector('.button-label');
    const originalLabel = buttonLabel?.textContent || 'Надіслати заявку';
    submitButton?.setAttribute('disabled', '');
    if (buttonLabel) buttonLabel.textContent = 'Надсилаємо…';

    try {
      const payload = buildLeadPayload(formData);
      const result = await postLeadJson(endpoint, payload);
      const deliveryChannel = result?.channel === 'formspree' ? 'formspree' : 'telegram';

      leadForm.reset();
      formatChosenManually = false;
      resetTurnstile();
      leadForm.querySelectorAll('[aria-invalid]').forEach((field) => field.removeAttribute('aria-invalid'));
      leadForm.classList.add('is-sent');
      setStatus('Дякуємо! Заявку отримано. Ми зв’яжемося з вами найближчим часом.', 'success');
      const eventType = payload.eventType;
      const conversionContext = {
        form_id: 'lead-form',
        event_type: eventType,
        delivery_channel: deliveryChannel
      };
      trackEvent('generate_lead', conversionContext);
      pushDataLayerEvent('lead_success', conversionContext);
      trackMeta('track', 'Lead');
      formStarted = false;
    } catch (error) {
      resetTurnstile();
      setStatus('Не вдалося надіслати заявку. Спробуйте ще раз або зв’яжіться з нами напряму.', 'error');
      trackFormEvent('form_submit_error', {
        error_code: String(error.code || 'submission_failed'),
        response_status: Number(error.status || 0)
      });
    } finally {
      submitButton?.removeAttribute('disabled');
      if (buttonLabel) buttonLabel.textContent = originalLabel;
    }
  };

  leadForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    isSubmitting = true;
    try {
      await submitLead();
    } finally {
      isSubmitting = false;
    }
  });
})();
