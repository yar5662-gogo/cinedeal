// 01. 篩選及排序：純函式，不操作 DOM，便於學習與測試。
function filterDeals(data, filters) {
  return data.filter(function(deal) {
    const districtMatch = filters.district === "all" || deal.district === filters.district;
    const cinemaMatch = filters.cinema === "all" || deal.cinema === filters.cinema;
    const dayMatch = filters.day === "all" || deal.day === "all" || deal.day === filters.day;
    const cardMatch = filters.cards.length === 0 || filters.cards.includes(deal.card);
    const identityMatch = filters.identity === "all" || deal.identity === "all" || deal.identity === filters.identity;
    const budgetMatch = deal.price <= filters.budget;
    return (!filters.type || filters.type === "all" || filters.type === deal.type) && districtMatch && cinemaMatch && dayMatch && cardMatch && identityMatch && budgetMatch;
  });
}
function sortDeals(data, order) {
  return data.slice().sort(function(a, b) {
    if (order === "price-desc") return b.price - a.price || a.id - b.id;
    if (order === "savings") return b.savings - a.savings || a.price - b.price || a.id - b.id;
    return a.price - b.price || a.id - b.id;
  });
}
function defaultFilters() {
  return { district:"all", cinema:"all", day:"all", cards:[], type:"all", identity:"all", budget:400 };
}
function filtersChanged(draft, applied) {
  return Object.keys(draft).some(key => key === "cards"
    ? draft.cards.length !== applied.cards.length || draft.cards.some(card => !applied.cards.includes(card))
    : draft[key] !== applied[key]);
}

if (typeof module !== "undefined") module.exports = { filterDeals, sortDeals, defaultFilters, filtersChanged };

// 02. 使用 DOM 取得表單、按鈕及結果區塊。
if (typeof document !== "undefined") {
  const form = document.querySelector("#filterForm");
  const districtSelect = document.querySelector("#district");
  const cinemaSelect = document.querySelector("#cinema");
  const budget = document.querySelector("#budget");
  const budgetValue = document.querySelector("#budgetValue");
  const sortSelect = document.querySelector("#sort");
  const dealList = document.querySelector("#dealList");
  const resultsCount = document.querySelector("#resultsCount");
  const appliedFilters = document.querySelector("#appliedFilters");
  const emptyState = document.querySelector("#emptyState");
  const filterToggle = document.querySelector("#filterToggle");
  const filterPanel = document.querySelector(".filter-panel");
  const filterCount = document.querySelector("#filterCount");
  const menuToggle = document.querySelector("#menuToggle");
  const navigation = document.querySelector("#navigation");
  const dayNames = { all:"不限日別", weekday:"限平日", weekend:"限假日" };
  let currentFilters = defaultFilters();

  // 03. 表單資料轉成一個 Object。
  function readForm() {
    const formData = new FormData(form);
    return {
      district: formData.get("district"),
      cinema: formData.get("cinema"),
      day: formData.get("day"),
      type: formData.get("offerType"),
      cards: formData.getAll("card"),
      identity: formData.get("identity"),
      budget: Number(formData.get("budget"))
    };
  }
  function updateCinemaOptions() {
    const previous = cinemaSelect.value;
    const available = cinemas.filter(function(cinema) {
      return districtSelect.value === "all" || cinema.district === districtSelect.value;
    });
    cinemaSelect.replaceChildren(new Option("所有影城", "all"));
    available.forEach(function(cinema) { cinemaSelect.add(new Option(cinema.name, cinema.id)); });
    if (available.some(function(cinema) { return cinema.id === previous; })) cinemaSelect.value = previous;
  }
  function updateBudget() { budgetValue.textContent = "NT$ " + budget.value; }

  function previewFilters() {
    const draft = readForm();
    const changed = filtersChanged(draft, currentFilters);
    const count = filterDeals(deals, draft).length;
    document.querySelector("#pendingNotice").hidden = !changed;
    document.querySelector("#searchLabel").textContent = changed
      ? "搜尋優惠（" + count + " 筆）" : "搜尋優惠";
  }

  function showResults() {
    if (window.matchMedia("(max-width: 1023px)").matches) closeFilter();
    const heading = document.querySelector("#resultsHeading");
    heading.focus({ preventScroll: true });
    document.querySelector("#resultsPanel").scrollIntoView({ block: "start" });
  }

  // 04. 使用 template literal 建立卡片（僅由本地、已核對的靜態資料生成）。
  function createCard(deal) {
    const card = document.createElement("article");
    card.className = "deal-card";
    const cardLabel = cardNames[deal.card];
    const eligibility = deal.condition;
    const requirement = {
      member: "須全額使用儲值金", morning: "限指定早場",
      receipt: "須持當期全聯紙本發票", student: "須出示學生證"
    }[deal.type] || cardLabel;
    const dayClass = deal.day === "all" ? "success" : "warning";
    card.innerHTML = `
      <div class="card-main">
        <div class="card-info">
          <span class="ticket-icon" aria-hidden="true"><img src="assets/cd-ticket.svg" alt=""></span>
          <div>
            <h3 class="card-title">${deal.cinemaName}</h3>
            <p class="card-subtitle">${deal.title}</p>
            <p class="card-meta">${deal.district} · ${cardLabel}</p>
          </div>
        </div>
        <div class="card-price">
          <div class="original-price">全票 <del>NT$ ${deal.original}</del></div>
          <div class="price"><span class="price-unit">NT$ </span>${deal.price}</div>
          <div class="savings">省下 NT$ ${deal.savings}</div>
        </div>
      </div>
      <div class="tags">
        <span class="tag requirement">${requirement}</span>
        <span class="tag ${dayClass}">${dayNames[deal.day]}</span>
        <span class="tag">一般 2D</span>
      </div>
      <details class="deal-details">
        <summary><span class="details-label">適用條件與官方票價</span> <span class="chevron" aria-hidden="true"></span></summary>
        <dl class="details-content">
          <div><dt>適用資格</dt><dd>${cardLabel}；${eligibility}</dd></div>
          <div><dt>觀影限制</dt><dd>${dayNames[deal.day]}，單張一般 2D 電影票。</dd></div>
          <div><dt>活動期限</dt><dd>${deal.validity}</dd></div>
          <div><dt>資料來源</dt><dd><a href="${deal.source}" target="_blank" rel="noopener noreferrer" class="source-link">影城官方票價 ↗</a>（${deal.checked} 查核）</dd></div>
        </dl>
      </details>`;
    return card;
  }
  function appliedLabels(filters) {
    const labels = [];
    if (filters.type !== "all") labels.push(typeNames[filters.type]);
    if (filters.district !== "all") labels.push(filters.district);
    if (filters.cinema !== "all") labels.push(cinemas.find(function(cinema) {return cinema.id === filters.cinema;}).name);
    if (filters.day !== "all") labels.push(filters.day === "weekday" ? "平日" : "假日");
    filters.cards.forEach(function(card) { labels.push(cardNames[card]); });
    if (filters.identity !== "all") labels.push(filters.identity === "student" ? "學生" : "一般");
    if (filters.budget !== 400) labels.push("NT$ " + filters.budget + " 以下");
    return labels;
  }
  function renderResults() {
    const filtered = filterDeals(deals, currentFilters);
    const sorted = sortDeals(filtered, sortSelect.value);
    const labels = appliedLabels(currentFilters);
    resultsCount.textContent = labels.length ? "找到 " + sorted.length + " 筆符合條件的優惠" : "目前共 " + sorted.length + " 筆優惠";
    if (sorted.length) {
      const lowest = Math.min(...sorted.map(item => item.price));
      resultsCount.textContent += " · 最低 NT$ " + lowest;
    }
    document.querySelector("#clearResults").hidden = !labels.length || !sorted.length;
    dealList.replaceChildren();
    sorted.forEach(function(deal) { dealList.appendChild(createCard(deal)); });
    emptyState.hidden = sorted.length !== 0;
    appliedFilters.replaceChildren();
    appliedFilters.hidden = labels.length === 0;
    filterCount.hidden = labels.length === 0;
    filterCount.textContent = String(labels.length);
    if (labels.length) {
      const label = document.createElement("span");
      label.textContent = "已套用：";
      appliedFilters.appendChild(label);
      labels.forEach(function(text) {
        const chip = document.createElement("span");
        chip.className = "filter-chip";
        chip.textContent = text;
        appliedFilters.appendChild(chip);
      });
    }
  }

  // 05. Event Listener：選條件不會立即執行搜尋；只有 submit 會套用。
  function closeFilter() {
    filterPanel.classList.remove("is-open");
    filterToggle.setAttribute("aria-expanded","false");
  }
  function resetFilters() {
    form.reset();
    updateCinemaOptions();
    updateBudget();
    sortSelect.value = "price-asc";
    currentFilters = defaultFilters();
    renderResults();
    previewFilters();
    showResults();
  }
  districtSelect.addEventListener("change", updateCinemaOptions);
  budget.addEventListener("input", updateBudget);
  form.addEventListener("change", previewFilters);
  budget.addEventListener("input", previewFilters);
  document.querySelector("#clearResults").addEventListener("click", resetFilters);
  form.addEventListener("submit", function(event) {
    event.preventDefault();
    currentFilters = readForm();
    renderResults();
    previewFilters();
    showResults();
  });
  sortSelect.addEventListener("change", renderResults);
  document.querySelector("#resetButton").addEventListener("click", resetFilters);
  document.querySelector("#emptyReset").addEventListener("click", resetFilters);
  filterToggle.addEventListener("click", function() {
    const open = filterPanel.classList.toggle("is-open");
    filterToggle.setAttribute("aria-expanded", String(open));
    if (open) filterToggle.scrollIntoView({ block: "start" });
  });
  menuToggle.addEventListener("click", function() {
    const open = navigation.classList.toggle("is-open");
    menuToggle.setAttribute("aria-expanded", String(open));
    menuToggle.setAttribute("aria-label", open ? "關閉導覽選單" : "開啟導覽選單");
  });
  navigation.querySelectorAll("a").forEach(function(link) {
    link.addEventListener("click", function() {
      navigation.classList.remove("is-open");
      menuToggle.setAttribute("aria-expanded", "false");
      menuToggle.setAttribute("aria-label", "開啟導覽選單");
    });
  });

  // 06. 由收錄資料生成可用選項，避免顯示尚未查證的卡別。
  for (const district of new Set(cinemas.map(item => item.district))) {
    districtSelect.add(new Option(district, district));
  }
  const typeSelect = document.querySelector("#offerType");
  for (const type of new Set(deals.map(item => item.type))) {
    typeSelect.add(new Option(typeNames[type] + "優惠", type));
  }
  const cards = new Set(deals.map(item => item.card));
  if ([...cards].some(key => key !== "none")) {
    document.querySelector("#cardHelp").textContent = "可複選，未勾選時顯示全部方案。";
    for (const key of cards) {
      const label = document.createElement("label");
      label.className = "check-option";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.name = "card";
      input.value = key;
      label.append(input, cardNames[key]);
      document.querySelector("#cardOptions").append(label);
    }
  }

  // 初始化：顯示所有優惠，預設由低價到高價。
  updateCinemaOptions();
  updateBudget();
  renderResults();
  previewFilters();
}
