(() => {
  'use strict';

  const editor = document.getElementById('editor');
  if (!editor) return;

  const formGrid = editor.querySelector('.formgrid');
  if (!formGrid) return;

  const style = document.createElement('style');
  style.id = 'editor-quality-styles';
  style.textContent = [
    '.quality-panel{margin:16px 0;padding:15px 16px;border:1px solid #e5e2d8;border-radius:12px;background:#faf9f5;color:#30352e}',
    '.quality-panel__heading{margin:0;font:600 16px/1.3 Georgia,serif}',
    '.quality-panel__intro{margin:5px 0 10px;color:#6d7268;font-size:11px;line-height:1.6}',
    '.quality-panel__summary{margin:0 0 9px;font-size:11px;font-weight:700}',
    '.quality-panel__list{display:grid;gap:7px;margin:0;padding:0;list-style:none}',
    '.quality-panel__item{display:grid;grid-template-columns:18px minmax(0,1fr);gap:7px;font-size:11px;line-height:1.55}',
    '.quality-panel__item strong{display:block;color:#30352e}',
    '.quality-panel__item span:last-child{display:block;color:#6d7268}',
    '.quality-panel__icon{font-weight:700;text-align:center}',
    '.quality-panel__item--error .quality-panel__icon{color:#a33d35}',
    '.quality-panel__item--warning .quality-panel__icon{color:#987044}',
    '.quality-panel__item--ok .quality-panel__icon{color:#426b4b}',
    '.quality-panel__note{margin:11px 0 0;padding-top:9px;border-top:1px solid #e8e5dc;color:#74776e;font-size:10px;line-height:1.6}',
    '@media(max-width:560px){.quality-panel{padding:13px}}'
  ].join('\n');
  document.head.appendChild(style);

  const panel = document.createElement('aside');
  panel.id = 'editorQualityPanel';
  panel.className = 'quality-panel';
  panel.setAttribute('aria-live', 'polite');
  panel.setAttribute('aria-label', 'Yayın öncesi içerik kontrolü');
  formGrid.insertAdjacentElement('afterend', panel);

  const getValue = (name) => {
    const field = editor.elements.namedItem(name);
    return field && typeof field.value === 'string' ? field.value.trim() : '';
  };

  function addItem(list, type, title, detail) {
    const item = document.createElement('li');
    item.className = 'quality-panel__item quality-panel__item--' + type;

    const icon = document.createElement('span');
    icon.className = 'quality-panel__icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = type === 'error' ? '!' : type === 'warning' ? '•' : '✓';

    const copy = document.createElement('span');
    const strong = document.createElement('strong');
    strong.textContent = title;
    const description = document.createElement('span');
    description.textContent = detail;
    copy.append(strong, description);
    item.append(icon, copy);
    list.appendChild(item);
  }

  function renderChecks() {
    const title = getValue('title');
    const sourceTitle = getValue('source_title');
    const sourceUrl = getValue('source_url');
    const literaryText = getValue('literary_text');
    const placeName = getValue('place_name');
    const latitudeText = getValue('latitude');
    const longitudeText = getValue('longitude');
    const status = getValue('status');

    const list = document.createElement('ul');
    list.className = 'quality-panel__list';
    let errors = 0;
    let warnings = 0;
    let checks = 0;

    if (title) {
      addItem(list, 'ok', 'Kayıt başlığı girilmiş.', 'Başlık alanı boş değil.');
      checks += 1;
    } else {
      addItem(list, 'error', 'Kayıt başlığı eksik.', 'Kaydetmeden önce başlık alanını doldur.');
      errors += 1;
    }

    if (sourceTitle && sourceUrl) {
      let validUrl = false;
      try {
        const parsed = new URL(sourceUrl);
        validUrl = parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch (_) {
        validUrl = false;
      }
      if (validUrl) {
        addItem(list, 'ok', 'Kaynak adı ve bağlantısı girilmiş.', 'Bağlantı biçimi HTTP/HTTPS olarak kontrol edildi; kaynağın güvenilirliği ayrıca araştırılmalıdır.');
        checks += 1;
      } else {
        addItem(list, 'error', 'Kaynak bağlantısı geçerli görünmüyor.', 'Kaynak bağlantısını http:// veya https:// ile başlayan tam bir adres olarak gir.');
        errors += 1;
      }
    } else {
      addItem(list, 'warning', 'Kaynak bilgisi tamamlanmamış.', 'Kaynağın adını ve mümkünse doğrudan erişilebilir bağlantısını ekle.');
      warnings += 1;
    }

    if (literaryText && !sourceUrl) {
      addItem(list, 'warning', 'Edebî metin için kaynak bağlantısı yok.', 'Alıntı veya metin parçasının hangi nüsha, baskı ya da kaynaktan alındığını belirt.');
      warnings += 1;
    }

    if (!latitudeText && !longitudeText) {
      addItem(list, 'warning', 'Koordinat girilmemiş.', 'Bu kayıt mevcut harita işaretçileri arasında gösterilmez.');
      warnings += 1;
    } else if (!latitudeText || !longitudeText) {
      addItem(list, 'error', 'Koordinat bilgisi eksik.', 'Haritada gösterim için hem enlem hem boylam girilmelidir.');
      errors += 1;
    } else {
      const latitude = Number(latitudeText);
      const longitude = Number(longitudeText);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        addItem(list, 'error', 'Koordinatlar sayısal değil.', 'Enlem ve boylam alanlarını sayısal değerlerle doldur.');
        errors += 1;
      } else if (latitude < 39.5 || latitude > 42 || longitude < 29 || longitude > 32) {
        addItem(list, 'error', 'Koordinatlar mevcut harita aralığının dışında.', 'Harita kodu enlem için 39.5–42, boylam için 29–32 aralığını kabul ediyor. Değerleri kaynak üzerinden tekrar kontrol et.');
        errors += 1;
      } else {
        addItem(list, 'ok', 'Koordinat biçimi mevcut harita aralığıyla uyumlu.', 'Bu yalnızca aralık kontrolüdür; gerçek mekânın doğruluğunu kanıtlamaz.');
        checks += 1;
        if (!placeName) {
          addItem(list, 'warning', 'Mekân adı eksik.', 'Koordinat girilmiş; ziyaretçinin anlayabilmesi için mekân adını da ekle.');
          warnings += 1;
        }
      }
    }

    const summary = document.createElement('p');
    summary.className = 'quality-panel__summary';
    summary.textContent = errors || warnings
      ? 'Kontrol özeti: ' + errors + ' hata · ' + warnings + ' uyarı · ' + checks + ' tamamlanan kontrol'
      : 'Kontrol özeti: ' + checks + ' temel kontrol tamamlandı.';

    const heading = document.createElement('h3');
    heading.className = 'quality-panel__heading';
    heading.textContent = 'Yayın öncesi içerik kontrolü';

    const intro = document.createElement('p');
    intro.className = 'quality-panel__intro';
    intro.textContent = status === 'published'
      ? 'Bu kayıt yayımlanmış olarak işaretlenecek. Eksik bilgileri gözden geçir.'
      : 'Taslak kaydı hazırlarken aşağıdaki kontrolleri kullanabilirsin.';

    const note = document.createElement('p');
    note.className = 'quality-panel__note';
    note.textContent = 'Bu yardımcı panel yalnızca alanların biçimini ve eksik bilgileri kontrol eder. Kaynağın akademik güvenilirliğini, alıntının doğruluğunu veya koordinatın gerçek mekânla örtüştüğünü otomatik olarak doğrulamaz. Bu kontrolleri yayımlamadan önce kaynak üzerinden araştırmacı olarak yapmalısın. Bu sürüm kaydetme ve yayımlama işlemlerini engellemez.';

    panel.replaceChildren(heading, intro, summary, list, note);
  }

  editor.addEventListener('input', renderChecks);
  editor.addEventListener('change', renderChecks);
  editor.addEventListener('reset', () => window.setTimeout(renderChecks, 0));

  const records = document.getElementById('records');
  if (records) records.addEventListener('click', () => window.setTimeout(renderChecks, 0));

  ['new', 'clear'].forEach((id) => {
    const button = document.getElementById(id);
    if (button) button.addEventListener('click', () => window.setTimeout(renderChecks, 0));
  });

  renderChecks();


  // Yazar profilleri için bağımsız yayın öncesi kontrol alanı.
  const writerEditor = document.getElementById('writerEditor');
  if (writerEditor) {
    const writerGrid = writerEditor.querySelector('.formgrid');
    if (writerGrid) {
      const writerPanel = document.createElement('aside');
      writerPanel.id = 'writerQualityPanel';
      writerPanel.className = 'quality-panel';
      writerPanel.setAttribute('aria-live', 'polite');
      writerPanel.setAttribute('aria-label', 'Yazar profili yayın öncesi içerik kontrolü');
      writerGrid.insertAdjacentElement('afterend', writerPanel);

      const getWriterValue = (name) => {
        const field = writerEditor.elements.namedItem(name);
        return field && typeof field.value === 'string' ? field.value.trim() : '';
      };

      const isHttpUrl = (value) => {
        try {
          const parsed = new URL(value);
          return parsed.protocol === 'https:' || parsed.protocol === 'http:';
        } catch (_) {
          return false;
        }
      };

      function renderWriterChecks() {
        const name = getWriterValue('name');
        const profession = getWriterValue('profession');
        const years = getWriterValue('years');
        const bio = getWriterValue('bio');
        const sakaryaRelation = getWriterValue('sakarya_relation');
        const sourceTitle = getWriterValue('source_title');
        const sourceUrl = getWriterValue('source_url');
        const status = getWriterValue('status');
        const photoPreview = document.getElementById('writerPreview');
        const photoInput = document.getElementById('writerPhoto');
        const hasPhoto = Boolean(photoPreview && photoPreview.querySelector('img')) ||
          Boolean(photoInput && photoInput.files && photoInput.files.length);

        const list = document.createElement('ul');
        list.className = 'quality-panel__list';
        let errors = 0;
        let warnings = 0;
        let checks = 0;

        if (name) {
          addItem(list, 'ok', 'Yazar adı girilmiş.', 'Profilin temel kimlik alanı boş değil.');
          checks += 1;
        } else {
          addItem(list, 'error', 'Yazar adı eksik.', 'Yazar profilini kaydetmek için ad ve soyad alanını doldur.');
          errors += 1;
        }

        if (bio) {
          addItem(list, 'ok', 'Biyografi metni girilmiş.', 'Biyografideki yaşam ve eser bilgilerini güvenilir kaynaklarla karşılaştır.');
          checks += 1;
        } else {
          addItem(list, 'warning', 'Biyografi eksik.', 'Yazarın yaşamı ve edebî üretimi hakkında kaynaklarla doğrulanmış kısa bir biyografi hazırla.');
          warnings += 1;
        }

        if (years) {
          addItem(list, 'ok', 'Yaşam yılları alanı doldurulmuş.', 'Tarihleri güvenilir bir biyografik kaynakla kontrol et; emin olmadığın yılı tahmin etme.');
          checks += 1;
        } else {
          addItem(list, 'warning', 'Yaşam yılları belirtilmemiş.', 'Doğrulanabiliyorsa doğum-ölüm yıllarını, yaşayan yazarlarda uygun yaşam bilgisini kaynakla birlikte belirt.');
          warnings += 1;
        }

        if (sakaryaRelation) {
          addItem(list, 'ok', 'Sakarya bağlantısı açıklanmış.', 'İlişkinin türünü (yaşam, eğitim, ziyaret, eser veya metin bağlantısı) açıkça belirt ve kaynakla kanıtla.');
          checks += 1;
        } else {
          addItem(list, 'warning', 'Sakarya bağlantısı açıklanmamış.', 'Yazarın Sakarya ile ilişkisi varsa kanıtlanabilir biçimde açıkla. Doğrulanamıyorsa ilişki varmış gibi yazma.');
          warnings += 1;
        }

        if (sourceTitle && sourceUrl) {
          if (isHttpUrl(sourceUrl)) {
            addItem(list, 'ok', 'Kaynak adı ve bağlantısı girilmiş.', 'Bağlantı biçimi kontrol edildi; kaynağın güvenilirliği ve metni gerçekten desteklediği ayrıca incelenmelidir.');
            checks += 1;
          } else {
            addItem(list, 'error', 'Kaynak bağlantısı geçerli görünmüyor.', 'Kaynak adresini http:// veya https:// ile başlayan tam bir bağlantı olarak gir.');
            errors += 1;
          }
        } else {
          addItem(list, 'warning', 'Kaynak bilgisi tamamlanmamış.', 'Biyografi ve Sakarya bağlantısını destekleyen kaynağın adını ve erişilebilir bağlantısını ekle.');
          warnings += 1;
        }

        if (profession) {
          addItem(list, 'ok', 'Meslek / edebî kimlik alanı doldurulmuş.', 'Şair, romancı, hikâyeci gibi tanımı kaynaklarla uyumlu kullan.');
          checks += 1;
        } else {
          addItem(list, 'warning', 'Meslek / edebî kimlik belirtilmemiş.', 'Uygun olduğunda yazarın edebî kimliğini ekle.');
          warnings += 1;
        }

        if (hasPhoto) {
          addItem(list, 'ok', 'Fotoğraf seçilmiş veya mevcut fotoğraf korunuyor.', 'Fotoğrafın kullanım iznini, doğru kişiye ait olduğunu ve kaynak bilgisini ayrıca kontrol et.');
          checks += 1;
        } else {
          addItem(list, 'warning', 'Yazar fotoğrafı eklenmemiş (isteğe bağlı).', 'Uygun ve kullanım hakkı doğrulanmış bir fotoğraf ekleyebilirsin. Fotoğraf olmaması tek başına profili geçersiz yapmaz.');
          warnings += 1;
        }

        const heading = document.createElement('h3');
        heading.className = 'quality-panel__heading';
        heading.textContent = 'Yazar profili · yayın öncesi içerik kontrolü';

        const intro = document.createElement('p');
        intro.className = 'quality-panel__intro';
        intro.textContent = status === 'published'
          ? 'Bu profil yayımlanmış olarak işaretlenecek. Eksik bilgileri ve kaynakları gözden geçir.'
          : 'Yazar profilini hazırlarken aşağıdaki bilimsel ve içerik kontrollerini kullanabilirsin.';

        const summary = document.createElement('p');
        summary.className = 'quality-panel__summary';
        summary.textContent = errors || warnings
          ? 'Kontrol özeti: ' + errors + ' hata · ' + warnings + ' uyarı · ' + checks + ' tamamlanan kontrol'
          : 'Kontrol özeti: ' + checks + ' temel kontrol tamamlandı.';

        const note = document.createElement('p');
        note.className = 'quality-panel__note';
        note.textContent = 'Bu alan yalnızca formdaki bilgilerin bulunup bulunmadığını ve kaynak bağlantısının biçimini kontrol eder. Biyografinin doğruluğunu, yaşam tarihlerini, Sakarya ilişkisini, fotoğrafın kişiye ait olduğunu veya kullanım hakkını otomatik olarak doğrulamaz. Yayımlamadan önce bu bilgileri güvenilir kaynaklardan araştırmacı olarak doğrula. Uyarılar kaydetme işlemini engellemez.';

        writerPanel.replaceChildren(heading, intro, summary, list, note);
      }

      writerEditor.addEventListener('input', renderWriterChecks);
      writerEditor.addEventListener('change', renderWriterChecks);
      writerEditor.addEventListener('reset', () => window.setTimeout(renderWriterChecks, 0));

      const writerRecords = document.getElementById('writerRecords');
      if (writerRecords) {
        writerRecords.addEventListener('click', () => window.setTimeout(renderWriterChecks, 0));
      }

      ['clearWriter', 'deleteWriter'].forEach((id) => {
        const button = document.getElementById(id);
        if (button) button.addEventListener('click', () => window.setTimeout(renderWriterChecks, 0));
      });

      renderWriterChecks();
    }
  }
})();