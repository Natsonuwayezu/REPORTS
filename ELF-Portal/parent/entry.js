(function () {
  'use strict';

  var params = new URLSearchParams(window.location.search);
  var incomingToken = params.get('t') || params.get('token');

  /* A QR link should bypass the visitor page and continue directly to the
     protected report flow. The token is still validated by the portal backend. */
  function forwardToken(token, replace) {
    var clean = String(token || '').trim();
    if (!clean) return false;
    try { window.sessionStorage.setItem('elf_portal_token', clean); } catch (e) { /* session storage may be unavailable */ }
    var destination = new URL('landing.html', window.location.href);
    destination.searchParams.set('t', clean);
    if (replace) window.location.replace(destination.toString());
    else window.location.assign(destination.toString());
    return true;
  }

  if (incomingToken) {
    forwardToken(incomingToken, true);
    return;
  }

  var dialog = document.getElementById('accessDialog');
  var video = document.getElementById('cameraVideo');
  var scannerFrame = document.getElementById('scannerFrame');
  var status = document.getElementById('statusMessage');
  var scannerStatus = document.getElementById('scannerStatus');
  var linkInput = document.getElementById('linkInput');
  var fileInput = document.getElementById('qrFile');
  var stream = null;
  var detector = null;
  var scanFrame = null;
  var scanning = false;
  var scanBusy = false;

  function tr(key, fallback) {
    if (window.ElfI18n && typeof window.ElfI18n.t === 'function') {
      return window.ElfI18n.t(key, null, fallback);
    }
    return fallback || key;
  }

  function setStatus(key, fallback, isError, target) {
    var el = target || status;
    if (!el) return;
    el.textContent = tr(key, fallback);
    el.classList.toggle('error', !!isError);
  }

  function extractToken(value) {
    var raw = String(value || '').trim();
    if (!raw) return '';

    /* Full URL or relative URL: accept only an explicit token query parameter. */
    try {
      var parsed = new URL(raw, window.location.href);
      var fromUrl = parsed.searchParams.get('t') || parsed.searchParams.get('token');
      if (fromUrl) return fromUrl.trim();
    } catch (e) { /* Continue with plain-token handling. */ }

    /* Do not accidentally treat an unrelated URL as a raw token. */
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) || raw.charAt(0) === '/') return '';
    if (/^\?t=/i.test(raw)) raw = raw.substring(3);
    else if (/^t=/i.test(raw)) raw = raw.substring(2);
    return raw.trim();
  }

  function submitAccess(value) {
    var token = extractToken(value);
    if (!token) {
      setStatus('entry.status.invalid_input', 'Please paste a valid report link or access token.', true);
      if (linkInput) linkInput.focus();
      return;
    }
    stopCamera();
    forwardToken(token, false);
  }

  function stopCamera() {
    scanning = false;
    scanBusy = false;
    if (scanFrame !== null) window.cancelAnimationFrame(scanFrame);
    scanFrame = null;
    if (stream) {
      stream.getTracks().forEach(function (track) { track.stop(); });
    }
    stream = null;
    if (video) video.srcObject = null;
    if (scannerFrame) scannerFrame.classList.remove('is-active');
  }

  function scheduleScan() {
    if (scanning) scanFrame = window.requestAnimationFrame(scanLoop);
  }

  async function scanLoop() {
    if (!scanning || !detector || !video || video.readyState < 2 || scanBusy) {
      scheduleScan();
      return;
    }
    scanBusy = true;
    try {
      var codes = await detector.detect(video);
      if (codes && codes.length && codes[0].rawValue) {
        scanning = false;
        setStatus('entry.status.qr_found', 'QR code detected. Opening the report…', false, scannerStatus);
        submitAccess(codes[0].rawValue);
        return;
      }
    } catch (e) { /* Ignore an occasional unreadable video frame and continue. */ }
    scanBusy = false;
    scheduleScan();
  }

  async function startCamera() {
    setStatus('entry.status.camera_starting', 'Starting camera…', false, scannerStatus);

    if (!('BarcodeDetector' in window)) {
      setStatus('entry.status.scanner_unsupported', 'QR scanning is not supported by this browser. Upload a QR image or paste the link instead.', true, scannerStatus);
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatus('entry.status.camera_https', 'Camera access requires HTTPS or localhost. Upload a QR image or paste the link instead.', true, scannerStatus);
      return;
    }

    try {
      var formats = await window.BarcodeDetector.getSupportedFormats();
      if (formats.indexOf('qr_code') === -1) {
        setStatus('entry.status.scanner_unsupported', 'QR scanning is not supported by this browser. Upload a QR image or paste the link instead.', true, scannerStatus);
        return;
      }
      detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
      video.srcObject = stream;
      await video.play();
      scannerFrame.classList.add('is-active');
      scanning = true;
      setStatus('entry.status.camera_scanning', 'Point your camera at the QR code on the report card.', false, scannerStatus);
      scheduleScan();
    } catch (error) {
      stopCamera();
      if (error && error.name === 'NotAllowedError') {
        setStatus('entry.status.camera_denied', 'Camera permission was denied. Allow camera access or use another method.', true, scannerStatus);
      } else {
        setStatus('entry.status.camera_failed', 'Could not start the camera. Please upload the QR image or paste the link.', true, scannerStatus);
      }
    }
  }

  async function decodeUploadedImage(file) {
    if (!file) return;
    if (!('BarcodeDetector' in window) || typeof window.createImageBitmap !== 'function') {
      setStatus('entry.status.image_unsupported', 'This browser cannot read QR images. Try a supported browser or paste the report link.', true);
      fileInput.value = '';
      return;
    }

    setStatus('entry.status.image_reading', 'Reading the QR image…', false);
    var bitmap = null;
    try {
      bitmap = await window.createImageBitmap(file);
      var imageDetector = new window.BarcodeDetector({ formats: ['qr_code'] });
      var codes = await imageDetector.detect(bitmap);
      if (!codes || !codes.length || !codes[0].rawValue) {
        setStatus('entry.status.image_no_qr', 'No QR code was found in that image. Try a clearer image or paste the link.', true);
        return;
      }
      setStatus('entry.status.qr_found', 'QR code detected. Opening the report…', false);
      submitAccess(codes[0].rawValue);
    } catch (error) {
      setStatus('entry.status.image_failed', 'Could not read that image. Try another image or paste the report link.', true);
    } finally {
      if (bitmap && typeof bitmap.close === 'function') bitmap.close();
      fileInput.value = '';
    }
  }

  function openDialog() {
    if (!dialog) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  function updateDocumentTitle() {
    if (window.ElfI18n && typeof window.ElfI18n.t === 'function') {
      document.title = window.ElfI18n.t('entry.document_title', null, 'Parent Portal · ECOLE LA FONTAINE');
    }
  }

  var openAccess = document.getElementById('openAccess');
  var scanMethod = document.getElementById('scanMethod');
  var closeDialog = document.getElementById('closeDialog');
  var startCameraButton = document.getElementById('startCamera');
  var continueButton = document.getElementById('continueButton');

  if (openAccess) openAccess.addEventListener('click', openDialog);
  if (scanMethod) scanMethod.addEventListener('click', openDialog);
  if (closeDialog) closeDialog.addEventListener('click', function () {
    stopCamera();
    if (dialog && typeof dialog.close === 'function') dialog.close();
    else if (dialog) dialog.removeAttribute('open');
  });
  if (startCameraButton) startCameraButton.addEventListener('click', startCamera);
  if (continueButton) continueButton.addEventListener('click', function () { submitAccess(linkInput ? linkInput.value : ''); });
  if (linkInput) linkInput.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') submitAccess(linkInput.value);
  });
  if (fileInput) fileInput.addEventListener('change', function (event) {
    var file = event.target.files && event.target.files[0];
    decodeUploadedImage(file);
  });
  if (dialog) {
    dialog.addEventListener('close', stopCamera);
    dialog.addEventListener('click', function (event) {
      if (event.target === dialog) {
        stopCamera();
        if (typeof dialog.close === 'function') dialog.close();
        else dialog.removeAttribute('open');
      }
    });
  }

  updateDocumentTitle();
  if (window.ElfI18n && typeof window.ElfI18n.onChange === 'function') {
    window.ElfI18n.onChange(updateDocumentTitle);
  }
  window.addEventListener('pagehide', stopCamera);
})();
