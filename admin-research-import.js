(() => {
  "use strict";

  const db = window.edebiyatAdminDb;
  const $ = (id) => document.getElementById(id);
  const state = { bundle: null, records: [], writers: [], skipped: 0 };

  const status = (message, kind = "") => {
    const node = $("researchImportStatus");
    if (!node) return;
    node.textContent = message;
    node.className = "status " + kind;
  };

  const normalize = (value) => (value || "")
    .toLocaleLowerCase("tr")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

  const archiveLinkValue = (candidate) => "archive-link:" + JSON.stringify({
    title: "Tarihî fotoğraf / arşiv kaynağı",
    url: candidate.url,
    description: candidate.description || "Tarihî fotoğraf adayı",
    rights_status: candidate.rights_status || "Yeniden kullanım izni ayrıca doğrulanmalı."
  });

  function renderPreview() {
    const recordsBox = $("researchRecordPreview");
    const writersBox = $("researchWriterPreview");
    if (!recordsBox || !writersBox) return;

    recordsBox.replaceChildren();
    writersBox.replaceChildren();

    state.records.forEach((item) => {
      const row = document.createElement("div");
      row.className = "row";
      const info = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = item.payload.title;
      const detail = document.createElement("small");
      detail.textContent = [
        item.payload.author || "Yazar bağlantısı yok",
        item.payload.place_name || item.payload.district || "Konum açıklaması yok",
        item.payload.latitude == null || item.payload.longitude == null
          ? "Koordinat eksik · haritada görünmez"
          : "Taslak · yayımlanmamış"
      ].join(" · ");
      info.append(title, detail);

      if (item.payload.image_url) {
        const photo = document.createElement("small");
        photo.textContent = "Kapak görseli: " + (item.notes || "Kaynak ve lisans açıklama alanında.");
        info.append(photo);
      }

      (item.historical_photo_candidates || []).forEach((candidate) => {
        if (!candidate.url) return;
        const link = document.createElement("a");
        link.href = candidate.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "Tarihî arşiv adayı ↗";
        link.title = candidate.rights_status || "Kullanım iznini kontrol et";
        link.style.display = "block";
        link.style.fontSize = "11px";
        info.append(link);
      });

      row.append(info);
      recordsBox.append(row);
    });

    state.writers.forEach((item) => {
      const row = document.createElement("div");
      row.className = "row";
      const info = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = item.payload.name;
      const detail = document.createElement("small");
      detail.textContent = [
        item.payload.profession || "Yazar",
        item.payload.years || "Yaşam yılları belirtilmemiş",
        "Taslak"
      ].join(" · ");
      info.append(title, detail);
      row.append(info);
      writersBox.append(row);
    });

    if (!state.records.length) recordsBox.textContent = "Eklenecek yeni mekân taslağı yok.";
    if (!state.writers.length) writersBox.textContent = "Eklenecek yeni yazar taslağı yok.";

    $("researchNewRecords").textContent = state.records.length;
    $("researchNewWriters").textContent = state.writers.length;
    $("researchSkipped").textContent = state.skipped;

    $("importResearchRecords").disabled = !state.bundle || !state.records.length;
    $("importResearchWriters").disabled = !state.bundle || !state.writers.length;
  }

  async function loadPackage() {
    if (!db) {
      status("Supabase bağlantısı hazır değil. Yönetici panelini kapatıp yeniden aç.", "error");
      return;
    }

    const button = $("loadResearchPackage");
    button.disabled = true;
    status("Araştırma paketi ve mevcut kayıtlar kontrol ediliyor…");

    try {
      const response = await fetch("./research/sakarya-place-import.json", { cache: "no-store" });
      if (!response.ok) {
        throw new Error("Araştırma paketi indirilemedi (HTTP " + response.status + ").");
      }

      const bundle = await response.json();
      if (!Array.isArray(bundle.records) || !Array.isArray(bundle.writers)) {
        throw new Error("Araştırma paketi beklenen kayıt yapısında değil.");
      }

      const [recordResult, writerResult] = await Promise.all([
        db.from("literary_records").select("id,title,author,place_name"),
        db.from("writer_profiles").select("id,name")
      ]);

      if (recordResult.error) throw new Error("Mekân kayıtları okunamadı: " + recordResult.error.message);
      if (writerResult.error) throw new Error("Yazar profilleri okunamadı: " + writerResult.error.message);

      const recordKeys = new Set((recordResult.data || []).map((record) => normalize(record.title)));
      const writerKeys = new Set((writerResult.data || []).map((writer) => normalize(writer.name)));

      state.records = [];
      state.writers = [];
      state.skipped = 0;

      for (const item of bundle.records) {
        const payload = item.payload || {};
        const key = normalize(payload.title);
        if (!key || !payload.title || recordKeys.has(key)) {
          state.skipped += 1;
          continue;
        }
        recordKeys.add(key);
        state.records.push(item);
      }

      for (const item of bundle.writers) {
        const payload = item.payload || {};
        const key = normalize(payload.name);
        if (!key || !payload.name || writerKeys.has(key)) {
          state.skipped += 1;
          continue;
        }
        writerKeys.add(key);
        state.writers.push(item);
      }

      state.bundle = bundle;
      renderPreview();

      const reviewCount = (bundle.existing_record_review || []).length;
      status(
        state.records.length + " yeni mekân ve " + state.writers.length +
        " yeni yazar taslağı hazır. " + state.skipped +
        " tekrar/eksik kayıt atlandı. " +
        (reviewCount ? reviewCount + " mevcut kayıt manuel inceleme bekliyor." : ""),
        "ok"
      );
    } catch (error) {
      state.bundle = null;
      state.records = [];
      state.writers = [];
      renderPreview();
      status(error.message || "Araştırma paketi yüklenemedi.", "error");
    } finally {
      button.disabled = false;
    }
  }

  async function insertDrafts(type) {
    const isRecords = type === "records";
    const items = isRecords ? state.records : state.writers;
    if (!items.length) return;

    const table = isRecords ? "literary_records" : "writer_profiles";
    const label = isRecords ? "mekân" : "yazar";
    const approved = window.confirm(
      items.length + " adet " + label + " taslağı " + table +
      " tablosuna eklenecek. Hepsi draft olarak kalacak. " +
      "Mevcut kayıtlar güncellenmeyecek veya silinmeyecek. Devam edilsin mi?"
    );
    if (!approved) return;

    const button = isRecords ? $("importResearchRecords") : $("importResearchWriters");
    button.disabled = true;
    status(label + " taslakları ekleniyor…");

    try {
      const payloads = items.map((item) => {
        const payload = { ...item.payload, status: "draft" };

        if (isRecords && Array.isArray(item.historical_photo_candidates)) {
          const existing = Array.isArray(payload.gallery_urls) ? payload.gallery_urls : [];
          const archiveLinks = item.historical_photo_candidates
            .filter((candidate) => candidate && /^https?:\/\//i.test(candidate.url || ""))
            .map(archiveLinkValue);
          payload.gallery_urls = [...existing, ...archiveLinks];
        }
        return payload;
      });

      const result = await db.from(table).insert(payloads);
      if (result.error) throw result.error;

      if (isRecords) state.records = [];
      else state.writers = [];
      renderPreview();

      if (typeof window.edebiyatReloadData === "function") {
        await window.edebiyatReloadData();
      }

      status(items.length + " " + label + " taslağı eklendi. Kayıtlar yayımlanmadı.", "ok");
      await loadPackage();
    } catch (error) {
      status("Taslaklar eklenemedi: " + (error.message || "Bilinmeyen hata"), "error");
      button.disabled = false;
    }
  }

  $("loadResearchPackage")?.addEventListener("click", loadPackage);
  $("importResearchRecords")?.addEventListener("click", () => insertDrafts("records"));
  $("importResearchWriters")?.addEventListener("click", () => insertDrafts("writers"));

  if (!db) {
    status("Supabase istemcisi bulunamadı. Yönetici panelini kapatıp yeniden aç.", "error");
  }
})();