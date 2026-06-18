/* =====================================================
   SIPATEN PRO | SCRIPT.JS SIAP DEPLOY
   Frontend: VS Code / Static Hosting
   Backend : Google Apps Script Web App
===================================================== */

/* =========================
   KONFIGURASI
========================= */

// Gunakan URL Web App Apps Script yang berakhiran /exec.
// Jika Anda deploy Code.gs baru, ganti URL di bawah dengan URL deployment terbaru.
const API_URL = "https://script.google.com/macros/s/AKfycbzrKxRt9AMrh7pdq7AZZI3B0p08o8jNYykXLRGNz5hV0MGpMVGvvtGsCXfFJpctskxs/exec";

const STATE = {
    petak: [],
    pembayaran: [],
    rekap: {},
    chartPendapatan: null,
    currentPage: "dashboardPage"
};

/* =========================
   HELPER DOM & FORMAT
========================= */

const $ = (id) => document.getElementById(id);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

function getValue(id) {
    const el = $(id);
    return el ? String(el.value || "").trim() : "";
}

function setValue(id, value) {
    const el = $(id);
    if (el) el.value = value ?? "";
}

function setText(id, value) {
    const el = $(id);
    if (el) el.textContent = value ?? "";
}

function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function jsArg(value) {
    return JSON.stringify(String(value ?? ""));
}

function normalizeText(value) {
    return String(value || "").trim();
}

function normalizeKey(value) {
    return normalizeText(value).toLowerCase().replace(/\s+/g, "");
}

function toNumber(value) {
    if (typeof value === "number") return value;

    const cleaned = String(value || "")
        .replace(/Rp/gi, "")
        .replace(/\s/g, "")
        .replace(/\./g, "")
        .replace(/,/g, ".")
        .replace(/[^\d.-]/g, "");

    const number = Number(cleaned);
    return Number.isFinite(number) ? number : 0;
}

function formatRupiah(value) {
    return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        maximumFractionDigits: 0
    }).format(toNumber(value));
}

function formatTanggal(value) {
    if (!value) return "-";
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return String(value);

    return date.toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "long",
        year: "numeric"
    });
}

function bulanIndonesia(number) {
    const bulan = [
        "",
        "Januari",
        "Februari",
        "Maret",
        "April",
        "Mei",
        "Juni",
        "Juli",
        "Agustus",
        "September",
        "Oktober",
        "November",
        "Desember"
    ];

    return bulan[Number(number)] || "";
}

function getCurrentPeriode() {
    const now = new Date();
    return `${bulanIndonesia(now.getMonth() + 1)} ${now.getFullYear()}`;
}

function getTodayInputValue() {
    return new Date().toISOString().slice(0, 10);
}

function getPetugasName() {
    return localStorage.getItem("sipaten_nama") || localStorage.getItem("sipaten_user") || "SYSTEM";
}

function sortPetak(a, b) {
    const aa = String(a.petak || "");
    const bb = String(b.petak || "");
    return aa.localeCompare(bb, "id", { numeric: true, sensitivity: "base" });
}

/* =========================
   UI FEEDBACK
========================= */

function showLoading() {
    $("loadingOverlay")?.classList.remove("hidden");
}

function hideLoading() {
    $("loadingOverlay")?.classList.add("hidden");
}

let toastTimer = null;

function showToast(message = "", type = "info") {
    const toast = $("toast");
    const toastText = $("toastText");
    const toastIcon = $("toastIcon");

    if (!toast || !toastText) return;

    clearTimeout(toastTimer);
    toast.className = `toast ${type}`;
    toastText.textContent = message;

    if (toastIcon) {
        const iconMap = {
            success: "fa-circle-check",
            error: "fa-circle-xmark",
            warning: "fa-triangle-exclamation",
            info: "fa-circle-info"
        };
        toastIcon.className = `fa-solid ${iconMap[type] || iconMap.info}`;
    }

    toast.classList.remove("hidden");

    toastTimer = setTimeout(() => {
        toast.classList.add("hidden");
    }, 3500);
}

/* =========================
   API
========================= */

function assertApiReady() {
    if (!API_URL || !API_URL.includes("script.google.com/macros/s/") || !API_URL.endsWith("/exec")) {
        throw new Error("API_URL belum benar. Masukkan URL Web App Apps Script yang berakhiran /exec di script.js.");
    }
}

async function apiGet(action, params = {}) {
    assertApiReady();

    const query = new URLSearchParams({ action, ...params });
    const response = await fetch(`${API_URL}?${query.toString()}`, { method: "GET" });

    if (!response.ok) {
        throw new Error("Server tidak merespons dengan benar");
    }

    const result = await response.json();

    if (result && result.success === false) {
        throw new Error(result.message || "Permintaan gagal");
    }

    return result;
}

async function apiPost(payload = {}) {
    assertApiReady();

    const response = await fetch(API_URL, {
        method: "POST",
        headers: {
            "Content-Type": "text/plain;charset=utf-8"
        },
        body: JSON.stringify(payload)
    });

    if (!response.ok) {
        throw new Error("Server tidak merespons dengan benar");
    }

    const result = await response.json();

    if (result && result.success === false) {
        throw new Error(result.message || "Permintaan gagal");
    }

    return result;
}

/* =========================
   LOGIN
========================= */

async function handleLogin(event) {
    event.preventDefault();

    const username = getValue("username");
    const password = getValue("password");

    if (!username || !password) {
        showToast("Username dan password wajib diisi", "warning");
        return;
    }

    try {
        showLoading();

        const result = await apiGet("login", { username, password });
        const user = result.user || {};

        localStorage.setItem("sipaten_login", "true");
        localStorage.setItem("sipaten_user", user.username || username);
        localStorage.setItem("sipaten_nama", user.nama || username);
        localStorage.setItem("sipaten_role", user.role || "USER");

        renderUserInfo();
        showApp();
        await refreshSemua();

        showToast("Login berhasil. Selamat bekerja.", "success");
    } catch (error) {
        console.error(error);
        showToast(error.message || "Login gagal", "error");
    } finally {
        hideLoading();
    }
}

function showApp() {
    $("loginPage")?.classList.add("hidden");
    $("app")?.classList.remove("hidden");
    showPage("dashboardPage");
}

function showLogin() {
    $("loginPage")?.classList.remove("hidden");
    $("app")?.classList.add("hidden");
}

function cekLogin() {
    if (localStorage.getItem("sipaten_login") === "true") {
        renderUserInfo();
        showApp();
        refreshSemua();
    } else {
        showLogin();
    }
}

function logout() {
    if (!confirm("Keluar dari aplikasi?")) return;

    localStorage.removeItem("sipaten_login");
    localStorage.removeItem("sipaten_user");
    localStorage.removeItem("sipaten_nama");
    localStorage.removeItem("sipaten_role");

    location.reload();
}

function renderUserInfo() {
    setText("sidebarNama", localStorage.getItem("sipaten_nama") || "Petugas");
    setText("sidebarRole", localStorage.getItem("sipaten_role") || "USER");
}

/* =========================
   NAVIGASI & TEMA
========================= */

function showPage(pageId) {
    STATE.currentPage = pageId;

    $$(".page").forEach(page => {
        page.classList.add("hidden");
        page.classList.remove("active-page");
    });

    const page = $(pageId);
    if (page) {
        page.classList.remove("hidden");
        page.classList.add("active-page");
    }

    $$(".nav-link").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.page === pageId);
    });

    const titleMap = {
        dashboardPage: "Dashboard",
        denahPage: "Denah Petak",
        petakPage: "Data Petak",
        bayarPage: "Pembayaran",
        riwayatPage: "Riwayat Pembayaran",
        penunggakPage: "Daftar Penunggak"
    };

    setText("pageTitle", titleMap[pageId] || "SIPATEN PRO");

    if (window.innerWidth <= 960) {
        $("sidebar")?.classList.remove("show");
    }

    if (pageId === "dashboardPage") renderChartPendapatan();
    if (pageId === "denahPage") renderDenah();
}

function toggleSidebar() {
    $("sidebar")?.classList.toggle("show");
}

function toggleDarkMode() {
    document.body.classList.toggle("dark");
    localStorage.setItem("sipaten_dark", document.body.classList.contains("dark") ? "true" : "false");
    renderChartPendapatan();
}

function loadDarkMode() {
    if (localStorage.getItem("sipaten_dark") === "true") {
        document.body.classList.add("dark");
    }
}

function loadTanggal() {
    const sekarang = new Date();
    setText("tanggalHari", sekarang.toLocaleDateString("id-ID", {
        weekday: "long",
        day: "2-digit",
        month: "long",
        year: "numeric"
    }));
}

/* =========================
   LOAD DATA
========================= */

async function refreshSemua() {
    await loadData();
}

async function loadData() {
    try {
        showLoading();

        const result = await apiGet("getAll");

        STATE.petak = Array.isArray(result.petak) ? result.petak : [];
        STATE.pembayaran = Array.isArray(result.pembayaran) ? result.pembayaran : [];
        STATE.rekap = result.rekap || {};

        renderDashboard();
        renderChartPendapatan();
        renderTabelPetak();
        renderRiwayat();
        renderPenunggak();
        renderDenah();
        renderDatalistPetak();

    } catch (error) {
        console.error(error);
        showToast(error.message || "Gagal memuat data", "error");
    } finally {
        hideLoading();
    }
}

/* =========================
   DASHBOARD
========================= */

function buildLocalRekap() {
    if (STATE.rekap && Object.keys(STATE.rekap).length > 0) {
        return {
            totalPetak: toNumber(STATE.rekap.totalPetak),
            terisi: toNumber(STATE.rekap.terisi),
            kosong: toNumber(STATE.rekap.kosong),
            membayar: toNumber(STATE.rekap.membayar),
            belumBayar: toNumber(STATE.rekap.belumBayar),
            menunggak: toNumber(STATE.rekap.menunggak),
            totalPendapatan: toNumber(STATE.rekap.totalPendapatan),
            pendapatanBulanIni: toNumber(STATE.rekap.pendapatanBulanIni),
            occupancyRate: toNumber(STATE.rekap.occupancyRate),
            pendapatanBulanan: STATE.rekap.pendapatanBulanan || {}
        };
    }

    const totalPetak = STATE.petak.length;
    const terisi = STATE.petak.filter(item => item.status === "Terisi").length;
    const kosong = STATE.petak.filter(item => item.status === "Kosong").length;
    const membayar = STATE.petak.filter(item => item.statusBayar === "MEMBAYAR").length;
    const belumBayar = STATE.petak.filter(item => item.statusBayar === "BELUM BAYAR").length;
    const menunggak = STATE.petak.filter(item => item.statusBayar === "MENUNGGAK").length;

    const totalPendapatan = STATE.pembayaran
        .filter(item => item.status === "MEMBAYAR")
        .reduce((sum, item) => sum + toNumber(item.nominal), 0);

    const now = new Date();
    const bulanIni = now.getMonth() + 1;
    const tahunIni = now.getFullYear();

    const pendapatanBulanIni = STATE.pembayaran
        .filter(item => item.status === "MEMBAYAR" && Number(item.bulan) === bulanIni && Number(item.tahun) === tahunIni)
        .reduce((sum, item) => sum + toNumber(item.nominal), 0);

    return {
        totalPetak,
        terisi,
        kosong,
        membayar,
        belumBayar,
        menunggak,
        totalPendapatan,
        pendapatanBulanIni,
        occupancyRate: totalPetak > 0 ? Math.round((terisi / totalPetak) * 100) : 0,
        pendapatanBulanan: {}
    };
}

function renderDashboard() {
    const rekap = buildLocalRekap();

    setText("totalPetak", rekap.totalPetak);
    setText("jumlahTerisi", rekap.terisi);
    setText("jumlahKosong", rekap.kosong);
    setText("jumlahBayar", rekap.membayar);
    setText("jumlahBelum", rekap.belumBayar);
    setText("jumlahTunggak", rekap.menunggak);
    setText("totalPendapatan", formatRupiah(rekap.totalPendapatan));
    setText("pendapatanBulan", formatRupiah(rekap.pendapatanBulanIni));
    setText("occupancyRate", `${rekap.occupancyRate}%`);
}

function renderChartPendapatan() {
    const canvas = $("chartPendapatan");
    if (!canvas || typeof Chart === "undefined") return;

    const labels = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    const dataBulanan = new Array(12).fill(0);
    const rekap = buildLocalRekap();

    if (rekap.pendapatanBulanan && Object.keys(rekap.pendapatanBulanan).length > 0) {
        for (let i = 1; i <= 12; i++) {
            dataBulanan[i - 1] = toNumber(rekap.pendapatanBulanan[i]);
        }
    } else {
        STATE.pembayaran.forEach(item => {
            if (item.status !== "MEMBAYAR") return;
            const index = Number(item.bulan || 0) - 1;
            if (index >= 0 && index < 12) dataBulanan[index] += toNumber(item.nominal);
        });
    }

    if (STATE.chartPendapatan) STATE.chartPendapatan.destroy();

    STATE.chartPendapatan = new Chart(canvas, {
        type: "bar",
        data: {
            labels,
            datasets: [{
                label: "Pendapatan",
                data: dataBulanan,
                borderWidth: 1,
                borderRadius: 10
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: (context) => formatRupiah(context.raw)
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: {
                        callback: (value) => formatRupiah(value)
                    }
                }
            }
        }
    });
}

/* =========================
   DATA PETAK
========================= */

function getFilteredPetak() {
    const keyword = getValue("searchPetak").toLowerCase();
    const blok = getValue("filterBlok");
    const status = getValue("filterStatus");

    let data = [...STATE.petak];

    if (keyword) {
        data = data.filter(item => {
            return [
                item.petak,
                item.blok,
                item.lantai,
                item.penyewa,
                item.usaha,
                item.hp,
                item.status,
                item.statusBayar
            ].some(value => String(value || "").toLowerCase().includes(keyword));
        });
    }

    if (blok) data = data.filter(item => String(item.blok || "") === blok);
    if (status) data = data.filter(item => String(item.status || "") === status);

    return data.sort(sortPetak);
}

function renderTabelPetak() {
    const tbody = $("tabelPetak");
    if (!tbody) return;

    const data = getFilteredPetak();
    setText("jumlahDataPetak", `${data.length} data`);

    if (data.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" class="empty-table">Tidak ada data petak.</td></tr>`;
        return;
    }

    tbody.innerHTML = data.map(item => `
        <tr>
            <td><strong>${escapeHtml(item.petak)}</strong></td>
            <td>${escapeHtml(item.blok || "-")}</td>
            <td>${escapeHtml(item.lantai || "-")}</td>
            <td>${escapeHtml(item.penyewa || "-")}</td>
            <td>${escapeHtml(item.usaha || "-")}</td>
            <td>
                ${renderBadgeStatusPetak(item.status)}
                ${renderBadgeStatusBayar(item.statusBayar)}
            </td>
            <td>${formatRupiah(item.setoran || 0)}</td>
            <td class="action-cell">
                <button type="button" class="mini-btn" onclick='editPetak(${jsArg(item.id)})'>Edit</button>
                <button type="button" class="mini-btn danger" onclick='hapusPetak(${jsArg(item.id)})'>Arsip</button>
                <button type="button" class="mini-btn info" onclick='lihatDetail(${jsArg(item.id)})'>Detail</button>
            </td>
        </tr>
    `).join("");
}

function renderBadgeStatusPetak(status) {
    if (status === "Terisi") return `<span class="badge badge-blue">Terisi</span>`;
    return `<span class="badge badge-peach">Kosong</span>`;
}

function renderBadgeStatusBayar(statusBayar) {
    if (statusBayar === "MEMBAYAR") return `<span class="badge badge-green">Membayar</span>`;
    if (statusBayar === "MENUNGGAK") return `<span class="badge badge-red">Menunggak</span>`;
    if (statusBayar === "BELUM BAYAR") return `<span class="badge badge-brown">Belum Bayar</span>`;
    if (statusBayar === "KOSONG") return `<span class="badge badge-peach">Kosong</span>`;
    return `<span class="badge badge-gray">Belum Ada Data</span>`;
}

async function simpanPetak(event) {
    event.preventDefault();

    const payload = {
        action: "simpanPetak",
        petak: getValue("petak"),
        blok: getValue("blok"),
        lantai: getValue("lantai"),
        penyewa: getValue("penyewa"),
        usaha: getValue("usaha"),
        hp: getValue("hp"),
        status: getValue("statusPetak"),
        setoran: getValue("setoran"),
        catatan: getValue("catatan"),
        petugas: getPetugasName()
    };

    if (!payload.petak) return showToast("Nomor petak wajib diisi", "warning");
    if (!payload.blok) return showToast("Blok wajib dipilih", "warning");

    try {
        showLoading();
        const result = await apiPost(payload);
        showToast(result.message || "Data petak berhasil disimpan", "success");
        resetFormPetak();
        await loadData();
    } catch (error) {
        console.error(error);
        showToast(error.message || "Gagal menyimpan data petak", "error");
    } finally {
        hideLoading();
    }
}

function editPetak(id) {
    const data = STATE.petak.find(item => String(item.id) === String(id));

    if (!data) {
        showToast("Data petak tidak ditemukan", "warning");
        return;
    }

    setValue("idPetak", data.id);
    setValue("petak", data.petak);
    setValue("blok", data.blok);
    setValue("lantai", data.lantai);
    setValue("penyewa", data.penyewa);
    setValue("usaha", data.usaha);
    setValue("hp", data.hp);
    setValue("statusPetak", data.status);
    setValue("setoran", data.setoran);
    setValue("catatan", data.catatan);

    tutupModal();
    showPage("petakPage");
    window.scrollTo({ top: 0, behavior: "smooth" });
}

async function updatePetak() {
    const id = getValue("idPetak");

    if (!id) {
        showToast("Pilih data petak yang akan diupdate", "warning");
        return;
    }

    const payload = {
        action: "updatePetak",
        id,
        petak: getValue("petak"),
        blok: getValue("blok"),
        lantai: getValue("lantai"),
        penyewa: getValue("penyewa"),
        usaha: getValue("usaha"),
        hp: getValue("hp"),
        status: getValue("statusPetak"),
        setoran: getValue("setoran"),
        catatan: getValue("catatan"),
        petugas: getPetugasName()
    };

    try {
        showLoading();
        const result = await apiPost(payload);
        showToast(result.message || "Data petak berhasil diupdate", "success");
        resetFormPetak();
        await loadData();
    } catch (error) {
        console.error(error);
        showToast(error.message || "Gagal update data petak", "error");
    } finally {
        hideLoading();
    }
}

async function hapusPetak(id = "") {
    const targetId = id || getValue("idPetak");

    if (!targetId) {
        showToast("Pilih data petak yang akan diarsipkan", "warning");
        return;
    }

    if (!confirm("Arsipkan data petak ini? Data tidak dihapus permanen, hanya dinonaktifkan dari portal.")) return;

    try {
        showLoading();
        const result = await apiPost({
            action: "hapusPetak",
            id: targetId,
            petugas: getPetugasName()
        });
        showToast(result.message || "Data petak berhasil diarsipkan", "success");
        resetFormPetak();
        await loadData();
    } catch (error) {
        console.error(error);
        showToast(error.message || "Gagal mengarsipkan data petak", "error");
    } finally {
        hideLoading();
    }
}

function resetFormPetak() {
    $("formPetak")?.reset();
    setValue("idPetak", "");
    setValue("lantai", "Bawah");
    setValue("statusPetak", "Terisi");
}

function renderDatalistPetak() {
    const list = $("listPetak");
    if (!list) return;

    const data = [...STATE.petak].sort(sortPetak);
    list.innerHTML = data.map(item => `
        <option value="${escapeHtml(item.petak)}">Blok ${escapeHtml(item.blok || "-")} - ${escapeHtml(item.lantai || "-")} - ${escapeHtml(item.penyewa || "Kosong")}</option>
    `).join("");
}

/* =========================
   PEMBAYARAN
========================= */

async function simpanPembayaran(event) {
    event.preventDefault();

    if (getValue("idPembayaran")) {
        await updatePembayaran();
        return;
    }

    const payload = {
        action: "simpanPembayaran",
        petak: getValue("bayarPetak"),
        penyewa: getValue("bayarPenyewa"),
        tanggal: getValue("tanggalBayar"),
        periode: getValue("periodeBayar"),
        nominal: getValue("nominalBayar"),
        status: getValue("statusBayar"),
        keterangan: getValue("keteranganBayar"),
        petugas: getPetugasName()
    };

    const valid = validatePayloadPembayaran(payload);
    if (!valid) return;

    try {
        showLoading();
        await attachFileIfAny(payload);

        const result = await apiPost(payload);
        showToast(result.message || "Pembayaran berhasil disimpan", "success");
        resetFormBayar();
        await loadData();
    } catch (error) {
        console.error(error);
        showToast(error.message || "Gagal menyimpan pembayaran", "error");
    } finally {
        hideLoading();
    }
}

function validatePayloadPembayaran(payload) {
    if (!payload.petak) {
        showToast("Nomor petak wajib diisi", "warning");
        return false;
    }

    if (!payload.tanggal) {
        showToast("Tanggal bayar wajib diisi", "warning");
        return false;
    }

    if (!payload.periode) {
        showToast("Periode bayar wajib diisi", "warning");
        return false;
    }

    if (payload.status === "MEMBAYAR" && toNumber(payload.nominal) <= 0) {
        showToast("Nominal wajib lebih dari 0 untuk status MEMBAYAR", "warning");
        return false;
    }

    return true;
}

async function attachFileIfAny(payload) {
    const input = $("buktiBayar");
    if (!input || !input.files || input.files.length === 0) return payload;

    const file = input.files[0];
    const maxSize = 8 * 1024 * 1024;

    if (file.size > maxSize) {
        throw new Error("Ukuran file terlalu besar. Maksimal 8 MB.");
    }

    const dataUrl = await readFileAsDataURL(file);
    payload.fileBase64 = dataUrl;
    payload.fileName = file.name;
    payload.fileMimeType = file.type || "application/octet-stream";

    return payload;
}

function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("Gagal membaca file bukti pembayaran"));
        reader.readAsDataURL(file);
    });
}

function previewFile() {
    const input = $("buktiBayar");
    const preview = $("filePreview");
    if (!input || !preview) return;

    const file = input.files && input.files[0];

    if (!file) {
        preview.classList.add("hidden");
        preview.innerHTML = "";
        return;
    }

    preview.classList.remove("hidden");
    preview.innerHTML = `
        <i class="fa-solid fa-paperclip"></i>
        <div>
            <strong>${escapeHtml(file.name)}</strong>
            <span>${(file.size / 1024 / 1024).toFixed(2)} MB</span>
        </div>
    `;
}

function editPembayaran(id) {
    const data = STATE.pembayaran.find(item => String(item.id) === String(id));

    if (!data) {
        showToast("Data pembayaran tidak ditemukan", "warning");
        return;
    }

    setValue("idPembayaran", data.id);
    setValue("bayarPetak", data.petak);
    setValue("bayarPenyewa", data.penyewa);
    setValue("tanggalBayar", data.tanggal);
    setValue("periodeBayar", data.periode);
    setValue("nominalBayar", data.nominal);
    setValue("statusBayar", data.status);
    setValue("keteranganBayar", data.keterangan);

    const preview = $("filePreview");
    if (preview) {
        if (data.buktiLink) {
            preview.classList.remove("hidden");
            preview.innerHTML = `
                <i class="fa-solid fa-link"></i>
                <div>
                    <strong>Bukti pembayaran lama tersedia</strong>
                    <a href="${escapeHtml(data.buktiLink)}" target="_blank" rel="noopener">Buka bukti</a>
                </div>
            `;
        } else {
            preview.classList.add("hidden");
            preview.innerHTML = "";
        }
    }

    tutupModal();
    showPage("bayarPage");
    window.scrollTo({ top: 0, behavior: "smooth" });
}

async function updatePembayaran() {
    const id = getValue("idPembayaran");

    if (!id) {
        showToast("Pilih data pembayaran yang akan diupdate", "warning");
        return;
    }

    const payload = {
        action: "updatePembayaran",
        id,
        petak: getValue("bayarPetak"),
        penyewa: getValue("bayarPenyewa"),
        tanggal: getValue("tanggalBayar"),
        periode: getValue("periodeBayar"),
        nominal: getValue("nominalBayar"),
        status: getValue("statusBayar"),
        keterangan: getValue("keteranganBayar"),
        petugas: getPetugasName()
    };

    const valid = validatePayloadPembayaran(payload);
    if (!valid) return;

    try {
        showLoading();
        await attachFileIfAny(payload);

        const result = await apiPost(payload);
        showToast(result.message || "Pembayaran berhasil diupdate", "success");
        resetFormBayar();
        await loadData();
    } catch (error) {
        console.error(error);
        showToast(error.message || "Gagal update pembayaran", "error");
    } finally {
        hideLoading();
    }
}

async function hapusPembayaran(id) {
    if (!id) {
        showToast("ID pembayaran tidak ditemukan", "warning");
        return;
    }

    if (!confirm("Arsipkan data pembayaran ini?")) return;

    try {
        showLoading();
        const result = await apiPost({
            action: "hapusPembayaran",
            id,
            petugas: getPetugasName()
        });
        showToast(result.message || "Pembayaran berhasil diarsipkan", "success");
        await loadData();
    } catch (error) {
        console.error(error);
        showToast(error.message || "Gagal mengarsipkan pembayaran", "error");
    } finally {
        hideLoading();
    }
}

function resetFormBayar() {
    $("formPembayaran")?.reset();
    setValue("idPembayaran", "");
    setValue("tanggalBayar", getTodayInputValue());
    setValue("periodeBayar", getCurrentPeriode());

    const preview = $("filePreview");
    if (preview) {
        preview.classList.add("hidden");
        preview.innerHTML = "";
    }
}

function isiPenyewaPembayaran() {
    const nomorPetak = normalizeKey(getValue("bayarPetak"));
    if (!nomorPetak) return;

    const data = STATE.petak.find(item => normalizeKey(item.petak) === nomorPetak);

    if (data) {
        setValue("bayarPenyewa", data.penyewa || "");
        if (!getValue("nominalBayar") && data.setoran) {
            setValue("nominalBayar", data.setoran);
        }
    }
}

/* =========================
   RIWAYAT & PENUNGGAK
========================= */

function getFilteredPembayaran() {
    const keyword = getValue("searchRiwayat").toLowerCase();
    let data = [...STATE.pembayaran];

    if (keyword) {
        data = data.filter(item => [
            item.tanggal,
            item.petak,
            item.penyewa,
            item.periode,
            item.nominal,
            item.status,
            item.keterangan
        ].some(value => String(value || "").toLowerCase().includes(keyword)));
    }

    return data.sort((a, b) => String(b.tanggal || "").localeCompare(String(a.tanggal || "")));
}

function renderRiwayat() {
    const tbody = $("tabelRiwayat");
    if (!tbody) return;

    const data = getFilteredPembayaran();
    setText("jumlahDataPembayaran", `${data.length} data`);

    if (data.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" class="empty-table">Belum ada riwayat pembayaran.</td></tr>`;
        return;
    }

    tbody.innerHTML = data.map(item => `
        <tr>
            <td>${escapeHtml(formatTanggal(item.tanggal))}</td>
            <td><strong>${escapeHtml(item.petak || "-")}</strong></td>
            <td>${escapeHtml(item.penyewa || "-")}</td>
            <td>${escapeHtml(item.periode || "-")}</td>
            <td>${formatRupiah(item.nominal || 0)}</td>
            <td>${renderBadgeStatusBayar(item.status)}</td>
            <td>
                ${item.buktiLink
                    ? `<a class="proof-link" href="${escapeHtml(item.buktiLink)}" target="_blank" rel="noopener"><i class="fa-solid fa-file-arrow-down"></i> Bukti</a>`
                    : `<span class="muted-text">-</span>`}
            </td>
            <td class="action-cell">
                <button type="button" class="mini-btn" onclick='editPembayaran(${jsArg(item.id)})'>Edit</button>
                <button type="button" class="mini-btn danger" onclick='hapusPembayaran(${jsArg(item.id)})'>Arsip</button>
            </td>
        </tr>
    `).join("");
}

function renderPenunggak() {
    const tbody = $("tabelPenunggak");
    if (!tbody) return;

    const data = STATE.petak
        .filter(item => item.status === "Terisi" && ["BELUM BAYAR", "MENUNGGAK"].includes(item.statusBayar))
        .sort(sortPetak);

    if (data.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="empty-table">Tidak ada data penunggak.</td></tr>`;
        return;
    }

    tbody.innerHTML = data.map(item => {
        const bulanMenunggak = Array.isArray(item.bulanMenunggak) ? item.bulanMenunggak : [];
        return `
            <tr>
                <td><strong>${escapeHtml(item.petak || "-")}</strong></td>
                <td>${escapeHtml(item.blok || "-")}</td>
                <td>${escapeHtml(item.lantai || "-")}</td>
                <td>${escapeHtml(item.penyewa || "-")}</td>
                <td>${escapeHtml(item.hp || "-")}</td>
                <td>
                    ${bulanMenunggak.length > 0
                        ? bulanMenunggak.map(x => `<span class="badge badge-red">${escapeHtml(x)}</span>`).join(" ")
                        : `<span class="badge badge-brown">Belum ada pembayaran</span>`}
                </td>
                <td>
                    <button type="button" class="mini-btn info" onclick='lihatDetail(${jsArg(item.id)})'>Detail</button>
                </td>
            </tr>
        `;
    }).join("");
}

/* =========================
   MODAL DETAIL
========================= */

function getPembayaranByPetak(petak) {
    return STATE.pembayaran
        .filter(item => normalizeKey(item.petak) === normalizeKey(petak))
        .sort((a, b) => String(b.tanggal || "").localeCompare(String(a.tanggal || "")));
}

function lihatDetail(id) {
    const item = STATE.petak.find(row => String(row.id) === String(id));

    if (!item) {
        showToast("Data detail tidak ditemukan", "warning");
        return;
    }

    const history = getPembayaranByPetak(item.petak);
    const detail = $("detailPetak");
    if (!detail) return;

    detail.innerHTML = `
        <div class="detail-grid">
            <div class="detail-card highlight">
                <span>Nomor Petak</span>
                <strong>${escapeHtml(item.petak || "-")}</strong>
            </div>
            <div class="detail-card">
                <span>Blok</span>
                <strong>${escapeHtml(item.blok || "-")}</strong>
            </div>
            <div class="detail-card">
                <span>Lantai</span>
                <strong>${escapeHtml(item.lantai || "-")}</strong>
            </div>
            <div class="detail-card">
                <span>Status</span>
                <strong>${renderBadgeStatusPetak(item.status)} ${renderBadgeStatusBayar(item.statusBayar)}</strong>
            </div>
        </div>

        <table class="detail-table">
            <tr><td>Penyewa/Pedagang</td><td>${escapeHtml(item.penyewa || "-")}</td></tr>
            <tr><td>Jenis Usaha</td><td>${escapeHtml(item.usaha || "-")}</td></tr>
            <tr><td>Nomor HP</td><td>${escapeHtml(item.hp || "-")}</td></tr>
            <tr><td>Setoran per Bulan</td><td>${formatRupiah(item.setoran || 0)}</td></tr>
            <tr><td>Total Bayar</td><td>${formatRupiah(item.totalBayar || 0)}</td></tr>
            <tr><td>Terakhir Bayar</td><td>${escapeHtml(formatTanggal(item.terakhirBayar))}</td></tr>
            <tr><td>Catatan</td><td>${escapeHtml(item.catatan || "-")}</td></tr>
        </table>

        <div class="modal-actions">
            <button type="button" class="btn btn-primary-soft" onclick='editPetak(${jsArg(item.id)})'>
                <i class="fa-solid fa-pen-to-square"></i> Edit Petak
            </button>
            <button type="button" class="btn btn-success-soft" onclick='preparePembayaran(${jsArg(item.id)})'>
                <i class="fa-solid fa-money-bill-wave"></i> Input Pembayaran
            </button>
        </div>

        <h3 class="detail-subtitle">Riwayat Pembayaran</h3>
        <div class="table-wrapper modal-table">
            <table>
                <thead>
                    <tr>
                        <th>Tanggal</th>
                        <th>Periode</th>
                        <th>Nominal</th>
                        <th>Status</th>
                        <th>Bukti</th>
                    </tr>
                </thead>
                <tbody>
                    ${history.length === 0
                        ? `<tr><td colspan="5" class="empty-table">Belum ada riwayat pembayaran.</td></tr>`
                        : history.map(row => `
                            <tr>
                                <td>${escapeHtml(formatTanggal(row.tanggal))}</td>
                                <td>${escapeHtml(row.periode || "-")}</td>
                                <td>${formatRupiah(row.nominal || 0)}</td>
                                <td>${renderBadgeStatusBayar(row.status)}</td>
                                <td>${row.buktiLink ? `<a class="proof-link" href="${escapeHtml(row.buktiLink)}" target="_blank" rel="noopener">Buka</a>` : "-"}</td>
                            </tr>
                        `).join("")}
                </tbody>
            </table>
        </div>
    `;

    $("modalPetak")?.classList.remove("hidden");
}

function preparePembayaran(id) {
    const item = STATE.petak.find(row => String(row.id) === String(id));
    if (!item) return;

    setValue("bayarPetak", item.petak || "");
    setValue("bayarPenyewa", item.penyewa || "");
    setValue("nominalBayar", item.setoran || "");
    setValue("statusBayar", "MEMBAYAR");
    setValue("tanggalBayar", getTodayInputValue());
    setValue("periodeBayar", getCurrentPeriode());

    tutupModal();
    showPage("bayarPage");
    window.scrollTo({ top: 0, behavior: "smooth" });
}

function tutupModal() {
    $("modalPetak")?.classList.add("hidden");
}

/* =========================
   DENAH VISUAL
========================= */

function normalPetakDenah(value) {
    return String(value || "").trim().toLowerCase().replace(/\s+/g, "");
}

function normalBlokDenah(value) {
    return String(value || "").trim().toUpperCase().replace("BLOK", "").trim();
}

function normalLantaiDenah(value) {
    const v = String(value || "").trim().toUpperCase();
    if (v === "ATAS" || v === "LANTAI 2" || v === "2" || v.includes("ATAS")) return "ATAS";
    return "BAWAH";
}

function findPetakBySlot(petak, blok, lantai) {
    return STATE.petak.find(item => {
        return normalPetakDenah(item.petak) === normalPetakDenah(petak)
            && normalBlokDenah(item.blok) === normalBlokDenah(blok)
            && normalLantaiDenah(item.lantai) === normalLantaiDenah(lantai);
    });
}

function lihatDetailSlot(petak, blok, lantai) {
    const item = findPetakBySlot(petak, blok, lantai);

    if (!item) {
        showToast(`Petak ${petak} Blok ${blok} Lantai ${lantai} belum ada di database`, "warning");
        return;
    }

    lihatDetail(item.id);
}

function getClassWarnaDenah(item) {
    const mode = getValue("modeDenah") || "hunian";

    if (!item) return "no-data";

    if (mode === "hunian") {
        return item.status === "Kosong" ? "status-kosong" : "status-terisi";
    }

    if (item.status === "Kosong" || item.statusBayar === "KOSONG") return "status-kosong";
    if (item.statusBayar === "MEMBAYAR") return "status-membayar";

    return "status-tidakbayar";
}

function getTitleDenah(item, petak, blok, lantai) {
    if (!item) return `Petak ${petak} Blok ${blok} Lantai ${lantai} belum ada di database`;

    return [
        `Petak: ${item.petak}`,
        `Blok: ${item.blok}`,
        `Lantai: ${item.lantai}`,
        `Penyewa: ${item.penyewa || "-"}`,
        `Usaha: ${item.usaha || "-"}`,
        `Status Petak: ${item.status || "-"}`,
        `Status Bayar: ${item.statusBayar || "-"}`
    ].join("\n");
}

function cellDenah(petak, blok, lantai, extraClass = "") {
    const item = findPetakBySlot(petak, blok, lantai);
    const warna = getClassWarnaDenah(item);
    const title = getTitleDenah(item, petak, blok, lantai);

    return `
        <button
            type="button"
            class="denah-cell ${warna} ${extraClass}"
            title="${escapeHtml(title)}"
            onclick='lihatDetailSlot(${jsArg(petak)}, ${jsArg(blok)}, ${jsArg(lantai)})'>
            ${escapeHtml(petak)}
        </button>
    `;
}

function emptyCellDenah() {
    return `<div class="denah-cell-empty"></div>`;
}

function facilityDenah(label, className = "") {
    return `<div class="denah-facility ${className}">${escapeHtml(label)}</div>`;
}

function angkaRange(start, end, step = 1) {
    const result = [];

    if (step > 0) {
        for (let i = start; i <= end; i += step) result.push(i);
    } else {
        for (let i = start; i >= end; i += step) result.push(i);
    }

    return result;
}

function renderLegendDenah() {
    const mode = getValue("modeDenah") || "hunian";
    const legend = $("legendDenah");
    if (!legend) return;

    if (mode === "hunian") {
        legend.innerHTML = `
            <div><span class="legend-box status-terisi"></span>Terisi</div>
            <div><span class="legend-box status-kosong"></span>Kosong</div>
            <div><span class="legend-box no-data"></span>Belum Ada Data</div>
        `;
        return;
    }

    legend.innerHTML = `
        <div><span class="legend-box status-membayar"></span>Membayar</div>
        <div><span class="legend-box status-tidakbayar"></span>Tidak Membayar</div>
        <div><span class="legend-box status-kosong"></span>Kosong</div>
        <div><span class="legend-box no-data"></span>Belum Ada Data</div>
    `;
}

function renderLegendDalamDenah() {
    const mode = getValue("modeDenah") || "hunian";

    if (mode === "hunian") {
        return `
            <div class="map-legend-inside">
                <div class="legend-title">KET:</div>
                <div><span class="legend-box status-terisi"></span>Terisi</div>
                <div><span class="legend-box status-kosong"></span>Kosong</div>
                <div><span class="legend-box no-data"></span>Belum Ada Data</div>
            </div>
        `;
    }

    return `
        <div class="map-legend-inside">
            <div class="legend-title">KET:</div>
            <div><span class="legend-box status-membayar"></span>Membayar</div>
            <div><span class="legend-box status-tidakbayar"></span>Tidak Membayar</div>
            <div><span class="legend-box status-kosong"></span>Kosong</div>
            <div><span class="legend-box no-data"></span>Belum Ada Data</div>
        </div>
    `;
}

function renderBlokA() {
    const numbers = angkaRange(17, 1, -1);
    let cells = "";

    numbers.forEach(num => {
        cells += cellDenah(num, "A", "Bawah");

        if (num === 9) cells += cellDenah("9a", "A", "Bawah", "denah-cell-small");
        else if (num === 1) cells += cellDenah("1a", "A", "Bawah", "denah-cell-small");
        else cells += emptyCellDenah();

        cells += cellDenah(num, "A", "Atas");
    });

    return `
        <div class="map-area map-a">
            <div class="map-label vertical">BLOK A</div>
            <div class="denah-a-head"><span>Lantai Bawah</span><span></span><span>Lantai Atas</span></div>
            <div class="denah-a-grid">${cells}</div>
        </div>
    `;
}

function renderBlokB() {
    const atasKiri = [33, 32, 31, 30];
    const atasKanan = [29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18];
    const bawahKiri = [30, 29, 28, 27];
    const bawahKanan = ["26a", 26, 25, "24a", 24, 23, 22, 21, 20, 19, 18];

    return `
        <div class="map-area map-b">
            <div class="map-label center">BLOK B</div>
            <div class="map-subtitle center">Lantai Atas</div>
            <div class="denah-row">
                ${atasKiri.map(x => cellDenah(x, "B", "Atas")).join("")}
                ${facilityDenah("POS DISHUB", "pos-dishub")}
                ${facilityDenah("Tangga", "tangga-box")}
                ${atasKanan.map(x => cellDenah(x, "B", "Atas")).join("")}
            </div>
            <div class="map-subtitle center bawah-label">Lantai Bawah</div>
            <div class="denah-row">
                ${bawahKiri.map(x => cellDenah(x, "B", "Bawah")).join("")}
                ${facilityDenah("", "pos-dishub kosong-facility")}
                ${facilityDenah("", "tangga-box kosong-facility")}
                ${bawahKanan.map(x => cellDenah(x, "B", "Bawah")).join("")}
            </div>
        </div>
    `;
}

function renderBlokC() {
    const atas = angkaRange(34, 49);
    const bawah = angkaRange(31, 46);
    let cells = "";

    for (let i = 0; i < Math.max(atas.length, bawah.length); i++) {
        const atasValue = atas[i];
        const bawahValue = bawah[i];

        cells += atasValue ? cellDenah(atasValue, "C", "Atas") : emptyCellDenah();
        cells += bawahValue ? cellDenah(bawahValue, "C", "Bawah") : emptyCellDenah();

        if (bawahValue === 31) cells += cellDenah("31a", "C", "Bawah", "denah-cell-small");
        else if (bawahValue === 44) cells += cellDenah("44a", "C", "Bawah", "denah-cell-small");
        else cells += emptyCellDenah();
    }

    return `
        <div class="map-area map-c">
            <div class="map-label vertical-c">BLOK C</div>
            <div class="denah-c-head"><span>Lantai Atas</span><span>Lantai Bawah</span><span></span></div>
            <div class="denah-c-grid">${cells}</div>
            <div class="tangga-c">Tangga</div>
        </div>
    `;
}

function renderBlokD() {
    const bawahKiri = [47, 48, 49, 50, 51, "51a"];
    const bawahKanan = ["52a", 52, 53, 54, 55, 56, 57, 58, 59, 60, 61];
    const atas = [50, 51, 52];

    return `
        <div class="map-area map-d">
            <div class="map-subtitle center">Lantai Bawah</div>
            <div class="denah-row">
                ${bawahKiri.map(x => cellDenah(x, "D", "Bawah")).join("")}
                ${facilityDenah("Tangga", "tangga-box")}
                ${facilityDenah("POS POLISI", "pos-polisi")}
                ${facilityDenah("Tangga", "tangga-box")}
                ${bawahKanan.map(x => cellDenah(x, "D", "Bawah")).join("")}
            </div>
            <div class="denah-d-atas">
                <span class="map-subtitle">Lantai Atas</span>
                <div class="denah-row">${atas.map(x => cellDenah(x, "D", "Atas")).join("")}</div>
            </div>
            <div class="map-label center blok-d-label">BLOK D</div>
        </div>
    `;
}

function renderBlokE() {
    const row1 = angkaRange(73, 83);
    const row2 = [72, 71, 70, 69, 68, "67a", 67, 66, 65, 64, 63, 62];

    return `
        <div class="map-area map-e">
            <div class="denah-row">${row1.map(x => cellDenah(x, "E", "Bawah")).join("")}</div>
            <div class="denah-row">${row2.map(x => cellDenah(x, "E", "Bawah")).join("")}</div>
            <div class="map-label center">BLOK E</div>
        </div>
    `;
}

function renderDenah() {
    const container = $("terminalMap");
    if (!container) return;

    renderLegendDenah();

    if (!STATE.petak || STATE.petak.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <i class="fa-solid fa-database"></i>
                <strong>Data petak belum tersedia</strong>
                <span>Silakan isi data petak terlebih dahulu pada menu Data Petak.</span>
            </div>
        `;
        return;
    }

    container.innerHTML = `
        <div class="terminal-map-scroll">
            <div class="terminal-blueprint">
                <div class="map-title-box">DENAH PETAK TERMINAL</div>
                ${renderBlokB()}
                ${renderBlokA()}
                ${renderBlokC()}
                ${renderBlokD()}
                ${renderBlokE()}
                ${renderLegendDalamDenah()}
            </div>
        </div>
    `;
}

/* =========================
   EXPORT
========================= */

function exportExcel() {
    if (typeof XLSX === "undefined") {
        showToast("Library Excel belum termuat", "error");
        return;
    }

    const dataPetak = getFilteredPetak().map(item => ({
        Petak: item.petak || "",
        Blok: item.blok || "",
        Lantai: item.lantai || "",
        Penyewa: item.penyewa || "",
        Usaha: item.usaha || "",
        HP: item.hp || "",
        StatusPetak: item.status || "",
        StatusBayar: item.statusBayar || "",
        Setoran: toNumber(item.setoran || 0),
        TotalBayar: toNumber(item.totalBayar || 0),
        JumlahBulanTerbayar: item.jumlahBulanTerbayar || 0,
        TerakhirBayar: item.terakhirBayar || "",
        Catatan: item.catatan || ""
    }));

    const dataPembayaran = STATE.pembayaran.map(item => ({
        Tanggal: item.tanggal || "",
        Petak: item.petak || "",
        Penyewa: item.penyewa || "",
        Periode: item.periode || "",
        Bulan: item.bulan || "",
        Tahun: item.tahun || "",
        Nominal: toNumber(item.nominal || 0),
        Status: item.status || "",
        Keterangan: item.keterangan || "",
        Bukti: item.buktiLink || ""
    }));

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(dataPetak), "Data Petak");
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(dataPembayaran), "Pembayaran");

    XLSX.writeFile(workbook, `SIPATEN_PRO_${getTodayInputValue()}.xlsx`);
}

function exportPDF() {
    if (!window.jspdf) {
        showToast("Library PDF belum termuat", "error");
        return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF("p", "mm", "a4");
    const data = getFilteredPetak();
    const rekap = buildLocalRekap();

    let y = 16;

    doc.setFontSize(16);
    doc.text("Laporan Data Petak Terminal", 14, y);
    y += 8;

    doc.setFontSize(10);
    doc.text(`Tanggal Cetak: ${new Date().toLocaleDateString("id-ID")}`, 14, y);
    y += 7;
    doc.text(`Total Petak: ${rekap.totalPetak} | Terisi: ${rekap.terisi} | Kosong: ${rekap.kosong} | Menunggak: ${rekap.menunggak}`, 14, y);
    y += 7;
    doc.text(`Total Pendapatan: ${formatRupiah(rekap.totalPendapatan)}`, 14, y);
    y += 10;

    doc.setFontSize(9);
    doc.text("Petak", 14, y);
    doc.text("Blok", 34, y);
    doc.text("Lantai", 48, y);
    doc.text("Penyewa", 72, y);
    doc.text("Status", 130, y);
    doc.text("Bayar", 158, y);
    y += 3;
    doc.line(14, y, 196, y);
    y += 6;

    data.forEach(item => {
        if (y > 280) {
            doc.addPage();
            y = 16;
        }

        doc.text(String(item.petak || "-").slice(0, 12), 14, y);
        doc.text(String(item.blok || "-").slice(0, 8), 34, y);
        doc.text(String(item.lantai || "-").slice(0, 15), 48, y);
        doc.text(String(item.penyewa || "-").slice(0, 30), 72, y);
        doc.text(String(item.status || "-").slice(0, 15), 130, y);
        doc.text(String(item.statusBayar || "-").slice(0, 20), 158, y);
        y += 7;
    });

    doc.save(`Laporan_SIPATEN_${getTodayInputValue()}.pdf`);
}

/* =========================
   EVENT BINDING
========================= */

function bindEvents() {
    $("loginForm")?.addEventListener("submit", handleLogin);
    $("btnLogout")?.addEventListener("click", logout);
    $("btnRefresh")?.addEventListener("click", refreshSemua);
    $("btnRefreshMap")?.addEventListener("click", renderDenah);
    $("btnDarkMode")?.addEventListener("click", toggleDarkMode);
    $("btnToggleSidebar")?.addEventListener("click", toggleSidebar);

    $$(".nav-link").forEach(button => {
        button.addEventListener("click", () => showPage(button.dataset.page));
    });

    $("formPetak")?.addEventListener("submit", simpanPetak);
    $("btnUpdatePetak")?.addEventListener("click", updatePetak);
    $("btnHapusPetak")?.addEventListener("click", () => hapusPetak());
    $("btnResetPetak")?.addEventListener("click", resetFormPetak);

    $("formPembayaran")?.addEventListener("submit", simpanPembayaran);
    $("btnUpdatePembayaran")?.addEventListener("click", updatePembayaran);
    $("btnResetBayar")?.addEventListener("click", resetFormBayar);

    $("searchPetak")?.addEventListener("input", renderTabelPetak);
    $("filterBlok")?.addEventListener("change", renderTabelPetak);
    $("filterStatus")?.addEventListener("change", renderTabelPetak);

    $("searchRiwayat")?.addEventListener("input", renderRiwayat);
    $("bayarPetak")?.addEventListener("input", isiPenyewaPembayaran);
    $("bayarPetak")?.addEventListener("change", isiPenyewaPembayaran);
    $("buktiBayar")?.addEventListener("change", previewFile);

    $("modeDenah")?.addEventListener("change", renderDenah);
    $("btnExportExcel")?.addEventListener("click", exportExcel);
    $("btnExportPDF")?.addEventListener("click", exportPDF);

    $("btnCloseModal")?.addEventListener("click", tutupModal);
    $("modalPetak")?.addEventListener("click", event => {
        if (event.target.id === "modalPetak") tutupModal();
    });

    document.addEventListener("keydown", event => {
        if (event.key === "Escape") tutupModal();
    });
}

/* =========================
   INIT
========================= */

window.addEventListener("load", () => {
    loadDarkMode();
    loadTanggal();
    bindEvents();
    resetFormBayar();
    resetFormPetak();
    cekLogin();

    setInterval(loadTanggal, 60000);
});

setInterval(() => {
    if (localStorage.getItem("sipaten_login") === "true") {
        refreshSemua();
    }
}, 300000);

/* =====================================================
   END SCRIPT.JS
===================================================== */
