(() => {
  "use strict";

  const db = window.edebiyatAdminDb;
  const $ = (id) => document.getElementById(id);
  const state = { bundle: null, records: [], writers: [], updates: [], skipped: 0 };
  const UPDATE_FIELDS = [
    "title", "author", "work_title", "category", "description",
    "literary_text", "place_name", "source_title", "source_url"
  ];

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


  function addPublishPackageButton() {
    if ($("publishResearchPackage")) return;
    const anchor = $("importResearchWriters");
    if (!anchor || !anchor.parentElement) return;
    const button = document.createElement("button");
    button.id = "publishResearchPackage";
    button.type = "button";
    button.className = "btn primary";
    button.textContent = "Araştırma paketi kayıtlarını ana sayfada yayımla";
    button.disabled = true;
    anchor.parentElement.appendChild(button);
    button.addEventListener("click", publishResearchPackage);
  }

  function validSakaryaCoordinate(payload) {
    const lat = Number(payload.latitude);
    const lng = Number(payload.longitude);
    return payload.latitude !== null && payload.latitude !== "" &&
      payload.longitude !== null && payload.longitude !== "" &&
      Number.isFinite(lat) && Number.isFinite(lng) &&
      lat >= 39.5 && lat <= 42 && lng >= 29 && lng <= 32;
  }

  async function publishResearchPackage() {
    if (!state.bundle) return;
    const records = state.bundle.records || [];
    const writers = state.bundle.writers || [];
    const eligibleRecords = records.filter(item => validSakaryaCoordinate(item.payload || {}));
    const invalidRecords = records.length - eligibleRecords.length;
    const approved = window.confirm(
      eligibleRecords.length + " mekân ve " + writers.length + " yazar ana sayfada yayımlanacak. " +
      "Yalnızca araştırma paketindeki eşleşen taslaklar yayımlanır; mevcut yayımlanmış içerikler değiştirilmez. " +
      "Yaklaşık konum olarak işaretlenmiş mekânlar haritada yaklaşık nokta olarak görünür. " +
      (invalidRecords ? invalidRecords + " koordinatı geçersiz mekân yayımlanmayacak. " : "") +
      "Devam edilsin mi?"
    );
    if (!approved) return;

    const button = $("publishResearchPackage");
    button.disabled = true;
    status("Mekânlar ve yazar profilleri yayımlanıyor…");
    let publishedRecords = 0, publishedWriters = 0, skippedRecords = 0, skippedWriters = 0;

    try {
      const [recordResult, writerResult] = await Promise.all([
        db.from("literary_records").select("id,title,status,latitude,longitude"),
        db.from("writer_profiles").select("id,name,status")
      ]);
      if (recordResult.error) throw new Error("Mekânlar okunamadı: " + recordResult.error.message);
      if (writerResult.error) throw new Error("Yazarlar okunamadı: " + writerResult.error.message);
      const dbRecords = recordResult.data || [];
      const dbWriters = writerResult.data || [];

      for (const item of eligibleRecords) {
        const payload = item.payload || {};
        const aliases = [payload.title, ...(item.match_titles || [])].map(normalize).filter(Boolean);
        const matches = dbRecords.filter(row => aliases.includes(normalize(row.title)));
        if (matches.length === 1 && matches[0].status === "draft") {
          const row = matches[0];
          if (!validSakaryaCoordinate(row)) { skippedRecords++; continue; }
          const result = await db.from("literary_records")
            .update({ status: "published" })
            .eq("id", row.id)
            .eq("status", "draft")
            .select("id,status");
          if (result.error) throw result.error;
          if (Array.isArray(result.data) && result.data.length === 1 && result.data[0].status === "published") {
            publishedRecords++;
          } else skippedRecords++;
        } else if (matches.length === 0) {
          const insertPayload = { ...payload, status: "published" };
          if (Array.isArray(item.historical_photo_candidates)) {
            const existing = Array.isArray(insertPayload.gallery_urls) ? insertPayload.gallery_urls : [];
            insertPayload.gallery_urls = [...existing, ...item.historical_photo_candidates
              .filter(candidate => candidate && /^https?:\\/\\//i.test(candidate.url || ""))
              .map(archiveLinkValue)];
          }
          const result = await db.from("literary_records").insert(insertPayload).select("id,status");
          if (result.error) throw result.error;
          if (Array.isArray(result.data) && result.data.length === 1) publishedRecords++;
          else skippedRecords++;
        } else skippedRecords++;
      }

      for (const item of writers) {
        const payload = item.payload || {};
        const matches = dbWriters.filter(row => normalize(row.name) === normalize(payload.name));
        if (matches.length === 1 && matches[0].status === "draft") {
          const result = await db.from("writer_profiles")
            .update({ status: "published" })
            .eq("id", matches[0].id)
            .eq("status", "draft")
            .select("id,status");
          if (result.error) throw result.error;
          if (Array.isArray(result.data) && result.data.length === 1 && result.data[0].status === "published") {
            publishedWriters++;
          } else skippedWriters++;
        } else if (matches.length === 0) {
          const result = await db.from("writer_profiles")
            .insert({ ...payload, status: "published" })
            .select("id,status");
          if (result.error) throw result.error;
          if (Array.isArray(result.data) && result.data.length === 1) publishedWriters++;
          else skippedWriters++;
        } else if (matches.length === 1 && matches[0].status === "published") {
          skippedWriters++;
        } else skippedWriters++;
      }

      if (typeof window.edebiyatReloadData === "function") await window.edebiyatReloadData();
      await loadPackage();
      status(
        publishedRecords + " mekân ve " + publishedWriters + " yazar yayımlandı. " +
        skippedRecords + " mekân ve " + skippedWriters + " yazar atlandı. " +
        "Ana sayfayı yenilediğinde yayımlanan kayıtlar görünür.",
        "ok"
      );
    } catch (error) {
      status("Yayımlama sırasında hata oluştu: " + (error.message || "Bilinmeyen hata") +
        ". Tamamlanan kayıtlar korunur; yeniden yükleyip kalanları kontrol edebilirsin.", "error");
    } finally {
      button.disabled = false;
    }
  }

  function addUpdateButton() {
    if ($("updateResearchDrafts")) return;
    const anchor = $("importResearchRecords");
    if (!anchor || !anchor.parentElement) return;
    const button = document.createElement("button");
    button.id = "updateResearchDrafts";
    button.type = "button";
    button.className = "btn primary";
    button.textContent = "Eşleşen taslakları güncelle";
    button.disabled = true;
    anchor.parentElement.insertBefore(button, anchor);
    button.addEventListener("click", updateDrafts);
  }

  function previewRow(container, titleText, detailText) {
    const row = document.createElement("div");
    row.className = "row";
    const info = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = titleText;
    const detail = document.createElement("small");
    detail.textContent = detailText;
    info.append(title, detail);
    row.append(info);
    container.append(row);
  }

  function renderPreview() {
    const recordsBox = $("researchRecordPreview");
    const writersBox = $("researchWriterPreview");
    if (!recordsBox || !writersBox) return;

    recordsBox.replaceChildren();
    writersBox.replaceChildren();

    state.updates.forEach(({ item }) => {
      previewRow(
        recordsBox,
        item.payload.title,
        "Mevcut taslak · edebî metin ve kaynak alanları güncellenecek"
      );
    });

    state.records.forEach((item) => {
      previewRow(
        recordsBox,
        item.payload.title,
        (item.payload.author || "Yazar bağlantısı yok") + " · Yeni taslak olarak eklenecek"
      );
    });

    state.writers.forEach((item) => {
      previewRow(
        writersBox,
        item.payload.name,
        (item.payload.profession || "Yazar") + " · Yeni taslak olarak eklenecek"
      );
    });

    if (!state.records.length && !state.updates.length) {
      recordsBox.textContent = "Eklenecek veya güncellenecek mekân taslağı yok.";
    }
    if (!state.writers.length) writersBox.textContent = "Eklenecek yeni yazar taslağı yok.";

    $("researchNewRecords").textContent = state.records.length;
    $("researchNewWriters").textContent = state.writers.length;
    $("researchSkipped").textContent = state.skipped;

    $("importResearchRecords").disabled = !state.bundle || !state.records.length;
    $("importResearchWriters").disabled = !state.bundle || !state.writers.length;
    const publishButton = $("publishResearchPackage");
    if (publishButton) {
      publishButton.disabled = !state.bundle || (!state.records.length && !state.writers.length && !state.updates.length);
    }
    const updateButton = $("updateResearchDrafts");
    if (updateButton) {
      updateButton.disabled = !state.bundle || !state.updates.length;
      updateButton.textContent = "Eşleşen taslakları güncelle (" + state.updates.length + ")";
    }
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
        db.from("literary_records").select("id,title,author,place_name,status"),
        db.from("writer_profiles").select("id,name")
      ]);

      if (recordResult.error) throw new Error("Mekân kayıtları okunamadı: " + recordResult.error.message);
      if (writerResult.error) throw new Error("Yazar profilleri okunamadı: " + writerResult.error.message);

      const dbRecords = recordResult.data || [];
      const writerKeys = new Set((writerResult.data || []).map((writer) => normalize(writer.name)));
      const usedIds = new Set();

      state.records = [];
      state.writers = [];
      state.updates = [];
      state.skipped = 0;

      for (const item of bundle.records) {
        const payload = item.payload || {};
        const names = [payload.title, ...(item.match_titles || [])]
          .map(normalize)
          .filter(Boolean);
        if (!names.length || !payload.title) {
          state.skipped += 1;
          continue;
        }

        const matches = dbRecords.filter((record) => names.includes(normalize(record.title)));
        const draftMatches = matches.filter((record) => record.status === "draft" && !usedIds.has(record.id));

        if (matches.length === 1 && draftMatches.length === 1) {
          usedIds.add(draftMatches[0].id);
          state.updates.push({ item, recordId: draftMatches[0].id, oldTitle: draftMatches[0].title });
        } else if (matches.length === 0) {
          state.records.push(item);
        } else {
          // Published, duplicate, or ambiguous titles are never modified and are not re-inserted.
          state.skipped += 1;
        }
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
        state.updates.length + " mevcut mekân taslağı güncellenmeye hazır; " +
        state.records.length + " yeni mekân ve " + state.writers.length +
        " yeni yazar taslağı hazır. " + state.skipped +
        " yayımdaki/tekrar/kararsız kayıt korundu. " +
        (reviewCount ? reviewCount + " mevcut kayıt (Meserret Oteli gibi) ayrı manuel incelemede." : ""),
        "ok"
      );
    } catch (error) {
      state.bundle = null;
      state.records = [];
      state.writers = [];
      state.updates = [];
      renderPreview();
      status(error.message || "Araştırma paketi yüklenemedi.", "error");
    } finally {
      button.disabled = false;
    }
  }

  async function updateDrafts() {
    if (!state.updates.length) return;
    const approved = window.confirm(
      state.updates.length + " mevcut mekân kaydının yalnızca TASLAK olanları güncellenecek. " +
      "Başlık, yazar/eser bilgisi, edebî metin ve kaynak alanları yenilenecek. " +
      "Kısa açıklama pakette boş olduğu için boş kalacak. Görseller, koordinatlar, etiketler ve yayın durumu korunacak. " +
      "Yayındaki kayıtlar ve Meserret Oteli/Sakarya Türküsü bu işlem kapsamı dışındadır. Devam edilsin mi?"
    );
    if (!approved) return;

    const button = $("updateResearchDrafts");
    button.disabled = true;
    let success = 0;
    let skipped = 0;
    status("Eşleşen taslak kayıtlar güncelleniyor…");

    try {
      for (const entry of state.updates) {
        const payload = {};
        for (const field of UPDATE_FIELDS) {
          if (Object.prototype.hasOwnProperty.call(entry.item.payload, field)) {
            payload[field] = entry.item.payload[field] === "" ? null : entry.item.payload[field];
          }
        }

        const result = await db.from("literary_records")
          .update(payload)
          .eq("id", entry.recordId)
          .eq("status", "draft")
          .select("id,title,status");

        if (result.error) throw result.error;
        if (Array.isArray(result.data) && result.data.length === 1 && result.data[0].status === "draft") {
          success += 1;
        } else {
          skipped += 1;
        }
      }

      if (typeof window.edebiyatReloadData === "function") {
        await window.edebiyatReloadData();
      }
      await loadPackage();
      status(
        success + " taslak kayıt güncellendi. " +
        skipped + " kayıt, artık taslak olmadığı veya eşleşmesi değiştiği için atlandı. " +
        "Yayımlanmış kayıtlar değiştirilmedi.",
        "ok"
      );
    } catch (error) {
      status("Güncelleme sırasında hata oluştu: " + (error.message || "Bilinmeyen hata") +
        ". Başarıyla tamamlanan kayıtlar korunur; tekrar yükleyip kalanları kontrol et.", "error");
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
      items.length + " adet yeni " + label + " taslağı " + table +
      " tablosuna eklenecek. Hepsi draft olarak kalacak. Devam edilsin mi?"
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

  addUpdateButton();
  addPublishPackageButton();
  $("loadResearchPackage")?.addEventListener("click", loadPackage);
  $("importResearchRecords")?.addEventListener("click", () => insertDrafts("records"));
  $("importResearchWriters")?.addEventListener("click", () => insertDrafts("writers"));

  if (!db) {
    status("Supabase istemcisi bulunamadı. Yönetici panelini kapatıp yeniden aç.", "error");
  }
})();