(() => {
  const params = new URLSearchParams(window.location.search);
  const incomingToken = params.get('t');
  if (incomingToken) {
    // Preserve the QR token for the next project page, then remove it from the visible URL.
    sessionStorage.setItem('elf_portal_token', incomingToken);
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete('t');
    history.replaceState({}, document.title, cleanUrl.pathname + cleanUrl.hash);
    // Step 1 of the agreed roadmap will provide landing.html.
    window.location.replace(`landing.html?t=${encodeURIComponent(incomingToken)}`);
    return;
  }

  const dialog = document.getElementById('scanDialog');
  const video = document.getElementById('cameraVideo');
  const cameraMessage = document.getElementById('cameraMessage');
  const errorBox = document.getElementById('scanError');
  let stream = null;
  let detector = null;
  let scanFrame = null;

  const stopCamera = () => {
    if (scanFrame) cancelAnimationFrame(scanFrame);
    scanFrame = null;
    if (stream) stream.getTracks().forEach(track => track.stop());
    stream = null;
    video.srcObject = null;
    video.classList.remove('active');
  };

  const openToken = token => {
    const clean = String(token || '').trim();
    if (!clean) {
      errorBox.textContent = 'Please scan a QR code or enter a valid access token.';
      return;
    }
    stopCamera();
    sessionStorage.setItem('elf_portal_token', clean);
    window.location.href = `landing.html?t=${encodeURIComponent(clean)}`;
  };

  document.getElementById('scanButton').addEventListener('click', () => {
    errorBox.textContent = '';
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else alert('Please use a modern browser to scan your report card QR code.');
  });
  document.getElementById('closeDialog').addEventListener('click', () => {
    stopCamera();
    dialog.close();
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog) {
      stopCamera();
      dialog.close();
    }
  });
  document.getElementById('openToken').addEventListener('click', () => openToken(document.getElementById('tokenInput').value));
  document.getElementById('tokenInput').addEventListener('keydown', event => {
    if (event.key === 'Enter') openToken(event.currentTarget.value);
  });

  const scanVideo = async () => {
    if (!detector || !video.readyState) return;
    try {
      const codes = await detector.detect(video);
      if (codes.length && codes[0].rawValue) {
        const raw = codes[0].rawValue;
        let token = raw;
        try {
          const url = new URL(raw);
          token = url.searchParams.get('t') || raw;
        } catch (_) {}
        openToken(token);
        return;
      }
    } catch (_) {}
    scanFrame = requestAnimationFrame(scanVideo);
  };

  document.getElementById('startCamera').addEventListener('click', async () => {
    errorBox.textContent = '';
    if (!('BarcodeDetector' in window)) {
      errorBox.textContent = 'QR scanning is not supported by this browser. Please upload a QR image or enter the token manually.';
      return;
    }
    try {
      const supported = await BarcodeDetector.getSupportedFormats();
      if (!supported.includes('qr_code')) throw new Error('QR scanning is unavailable in this browser.');
      detector = new BarcodeDetector({ formats: ['qr_code'] });
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      video.srcObject = stream;
      video.classList.add('active');
      cameraMessage.textContent = 'Point your camera at the QR code on the report card.';
      cameraMessage.hidden = true;
      await video.play();
      scanVideo();
    } catch (error) {
      errorBox.textContent = error.name === 'NotAllowedError'
        ? 'Camera permission was denied. Allow camera access or use another option.'
        : 'Could not start the camera. Use a secure HTTPS connection, upload a QR image, or enter the token manually.';
    }
  });

  document.getElementById('qrFile').addEventListener('change', async event => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    errorBox.textContent = '';
    if (!('BarcodeDetector' in window)) {
      errorBox.textContent = 'QR image reading is not supported by this browser. Please enter the token manually.';
      return;
    }
    try {
      const detectorForImage = new BarcodeDetector({ formats: ['qr_code'] });
      const bitmap = await createImageBitmap(file);
      const codes = await detectorForImage.detect(bitmap);
      bitmap.close && bitmap.close();
      if (!codes.length) throw new Error('No QR code found in that image.');
      let raw = codes[0].rawValue;
      try { const url = new URL(raw); raw = url.searchParams.get('t') || raw; } catch (_) {}
      openToken(raw);
    } catch (error) {
      errorBox.textContent = error.message || 'Could not read that QR image. Try a clearer image or enter the token manually.';
    } finally {
      event.target.value = '';
    }
  });

  document.getElementById('language').addEventListener('change', event => {
    const language = event.target.value;
    if (language !== 'en') {
      errorBox.textContent = 'French and Kinyarwanda translations will be connected with the portal language files in the implementation step.';
      if (!dialog.open) dialog.showModal();
    }
  });
  window.addEventListener('pagehide', stopCamera);
})();
