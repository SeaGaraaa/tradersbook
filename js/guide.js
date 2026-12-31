// Инструкция «Как подключить торговый счёт» на экране API (Настройки → Подключения и AI).
// Тексты на двух языках лежат здесь целиком, чтобы абзацы не дробить по словарю i18n.
import { LANG } from "./i18n.js";

const L = (ru, en) => (LANG === "en" ? en : ru);
const ol = (items) => `<ol>${items.map((x) => `<li>${x}</li>`).join("")}</ol>`;
const dl = (rows) => `<dl>${rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl>`;
const link = (url, text) => `<a href="${url}" target="_blank" rel="noopener">${text}</a>`;
const go = (src, text) => `<button type="button" class="btn primary sm" data-gdgo="${src}">${text}</button>`;

const sections = () => [
  ["pick", L("Какой способ выбрать", "Which method to choose"),
    dl([
      [L("Отчёт файлом — MT4, MT5", "Report file — MT4, MT5"), L("Проще всего начать с него: ключи и пароли не нужны.", "The easiest start: no keys or passwords needed.")],
      [L("MetaApi — MT4, MT5", "MetaApi — MT4, MT5"), L("Без выгрузки файлов. Нужны токен MetaApi, номер счёта, пароль инвестора и сервер.", "No file exports. You need a MetaApi token, account number, investor password and server.")],
      [L("API биржи — Binance, Bybit, OKX", "Exchange API — Binance, Bybit, OKX"), L("Нужен API-ключ только для чтения.", "You need a read-only API key.")],
    ])
    + `<p>${L("Перед загрузкой проверь часовой пояс журнала в «Настройках»: по нему запишется время сделок. Приложение только читает историю и не может открывать или закрывать сделки.",
      "Before importing, check the journal time zone in Settings: trade times are saved in it. The app only reads history and cannot open or close trades.")}</p>`],

  ["file", L("MT4/MT5: отчёт файлом", "MT4/MT5: report file"),
    ol([
      L("Открой терминал на компьютере, вкладка «История» (в MT4 — «История счёта»).", "Open the terminal on a computer, the “History” tab (“Account History” in MT4)."),
      L("Правый клик по списку → выбери период, например всю историю.", "Right-click the list → choose a period, for example all history."),
      L("Снова правый клик → «Отчёт» → HTML. Сохрани файл.", "Right-click again → “Report” → HTML. Save the file."),
      L("Здесь нажми «Отчёт MT4/MT5 (файл)» → «Выбрать файл отчёта».", "Here press “MT4/MT5 report (file)” → “Choose report file”."),
      L("Проверь «Время сервера в отчёте»: приложение определяет его само, но может ошибиться, если файл сохранён давно.", "Check “Server time in the report”: the app detects it, but may be wrong if the file was saved long ago."),
      L("Нажми «Показать сделки».", "Press “Show trades”."),
    ])
    + `<p>${L("Позже загрузи свежий отчёт так же: уже записанные сделки не задвоятся.", "Later, load a fresh report the same way: trades already saved are not duplicated.")}</p>`
    + go("file", L("Загрузить отчёт", "Load a report"))],

  ["metaapi", L("MT4/MT5 через MetaApi", "MT4/MT5 via MetaApi"),
    `<div class="gd-warn">${L("Вводи только пароль инвестора: он даёт просмотр без торговли. Основной пароль счёта не вводи. Если проп-компания запрещает доступ сторонних сервисов, используй отчёт файлом.",
      "Enter only the investor password: it allows viewing without trading. Never enter the main account password. If your prop firm forbids third-party access, use the report file.")}</div>`
    + ol([
      L(`Зарегистрируйся на ${link("https://metaapi.cloud", "metaapi.cloud")} и скопируй токен на ${link("https://app.metaapi.cloud/token", "app.metaapi.cloud/token")}. Это сторонний сервис, тарифы смотри на его сайте.`,
        `Sign up at ${link("https://metaapi.cloud", "metaapi.cloud")} and copy the token from ${link("https://app.metaapi.cloud/token", "app.metaapi.cloud/token")}. It is a third-party service; see its site for pricing.`),
      L("Найди пароль инвестора в письме или личном кабинете брокера либо проп-компании.", "Find the investor password in the email or dashboard of your broker or prop firm."),
      L("Нажми «MetaTrader 4/5 через MetaApi» и вставь токен, номер счёта, пароль инвестора и платформу. Сервер — точно как в терминале.", "Press “MetaTrader 4/5 via MetaApi” and enter the token, account number, investor password and platform. The server must match the terminal exactly."),
      L("«ID счёта в MetaApi» оставь пустым, если не добавлял счёт в MetaApi сам.", "Leave “MetaApi account ID” empty unless you added the account in MetaApi yourself."),
      L("Нажми «Подключить», затем в «Моих подключениях» — «Загрузить сделки».", "Press “Connect”, then “Import trades” under “My connections”."),
    ])
    + `<p>${L("Пароль инвестора уходит в MetaApi при подключении, приложение его не хранит. Токен хранится только на этом устройстве.", "The investor password is sent to MetaApi when connecting; the app does not store it. The token is kept only on this device.")}</p>`
    + go("metaapi", L("Подключить MetaApi", "Connect MetaApi"))],

  ["crypto", L("Биржи: Binance, Bybit, OKX", "Exchanges: Binance, Bybit, OKX"),
    `<div class="gd-warn">${L("Создавай ключ только для чтения. Торговлю и вывод средств не включай.", "Create a read-only key. Do not enable trading or withdrawals.")}</div>`
    + dl([
      ["Binance Futures", L("Профиль → Управление API → Создать API → «Разрешить чтение». Скопируй API Key и Secret Key.", "Profile → API Management → Create API → “Enable Reading”. Copy the API Key and Secret Key.")],
      ["Bybit", L("Профиль → API → Создать новый ключ → «Системный» → «Только чтение». Скопируй API Key и API Secret.", "Profile → API → Create New Key → “System-generated” → “Read-Only”. Copy the API Key and API Secret.")],
      ["OKX", L("Профиль → API → Создать ключ API → «Чтение». Скопируй API Key, Secret Key и Passphrase.", "Profile → API → Create API key → “Read”. Copy the API Key, Secret Key and Passphrase.")],
    ])
    + ol([
      L("Нажми название биржи ниже, вставь данные ключа и нажми «Подключить».", "Press the exchange name below, paste the key details and press “Connect”."),
      L("В «Моих подключениях» выбери период и нажми «Загрузить сделки».", "Under “My connections” choose a period and press “Import trades”."),
    ])
    + `<p>${L("Загружаются сделки не старше 180 дней у Binance и 720 дней у Bybit. Ключи хранятся только на этом устройстве: на другом бирже нужно подключиться заново.", "Trades go back up to 180 days for Binance and 720 days for Bybit. Keys are kept only on this device; connect again on another one.")}</p>`
    + `<div class="gd-btns">${go("binance", "Binance")}${go("bybit", "Bybit")}${go("okx", "OKX")}</div>`],

  ["check", L("Проверка перед записью в журнал", "Checking before saving to the journal"),
    ol([
      L("Сверь время входа одной-двух сделок с терминалом с учётом часового пояса журнала.", "Compare the entry time of one or two trades with the terminal, allowing for the journal time zone."),
      L("Сними галочки с лишних сделок. В следующий раз они будут с пометкой «скрыта».", "Untick trades you do not want. Next time they are marked “hidden”."),
      L("«Дополнить» — сделка уже в журнале, допишутся только пустые поля.", "“Fill in” means the trade is already in the journal; only empty fields are filled."),
      L("Нажми «Добавить в журнал».", "Press “Add to journal”."),
    ])
    + `<p>${L("POI, Entry, скриншоты и заметки заполняешь сам. Risk и RR считаются только для MT4/MT5, иногда по последнему стопу: если двигал его, проверь их. У бирж Profit в процентах — оценка по текущему балансу.",
      "You fill in POI, Entry, screenshots and notes. Risk and RR are calculated only for MT4/MT5, sometimes from the last stop: check them if you moved it. For exchanges, Profit in percent is an estimate from the current balance.")}</p>`
    + `<p>${L("Новые сделки сами не подгружаются: нажимай «Загрузить сделки» или загружай свежий отчёт.", "New trades are not loaded automatically: press “Import trades” or load a fresh report.")}</p>`],

  ["fix", L("Если не получилось", "If something went wrong"),
    dl([
      [L("В файле не нашлось закрытых позиций", "No closed positions found in the file"), L("Сохрани отчёт именно в HTML и проверь, что в периоде есть закрытые сделки.", "Save the report as HTML and make sure the period contains closed trades.")],
      [L("Время сделок сдвинуто", "Trade times are shifted"), L("Нажми «Назад», измени «Время сервера в отчёте» и снова нажми «Показать сделки».", "Press “Back”, change “Server time in the report” and press “Show trades” again.")],
      [L("Счёт не подключился или брокер не найден", "Account did not connect or broker not found"), L("Проверь номер счёта, пароль инвестора и сервер. Название сервера скопируй из окна входа терминала.", "Check the account number, investor password and server. Copy the server name from the terminal login window.")],
      [L("Биржа отклоняет ключ", "The exchange rejects the key"), L("Проверь, что ключ скопирован целиком, не истёк и разрешает чтение.", "Check that the key is copied in full, has not expired and allows reading.")],
      [L("Risk пустой", "Risk is empty"), L("Стоп не найден или стоял в безубытке. Впиши Risk вручную.", "The stop was not found or was at breakeven. Enter Risk manually.")],
    ])
    + `<p>${L("Чтобы отключить счёт, нажми × в «Моих подключениях». Сделки в журнале останутся. Сам ключ удали на бирже, а счёт — в кабинете MetaApi.",
      "To disconnect an account, press × under “My connections”. Trades stay in the journal. Delete the key itself on the exchange, and the account in your MetaApi dashboard.")}</p>`],
];

// open — Set открытых разделов ("" — вся инструкция): экран перерисовывается, раскрытое должно остаться.
export function guideHtml(open) {
  const o = (k) => (open.has(k) ? "open" : "");
  return `<details class="panel gd" id="cxGuide" data-gd="" ${o("")}>
    <summary><b>${L("Как подключить торговый счёт", "How to connect a trading account")}</b><small class="muted">${L("Пошагово: MT4/MT5, проп-счета и биржи", "Step by step: MT4/MT5, prop accounts and exchanges")}</small></summary>
    ${sections().map(([k, title, body]) => `<details class="gd-sec" data-gd="${k}" ${o(k)}><summary>${title}</summary><div class="gd-body">${body}</div></details>`).join("")}
  </details>`;
}

export function trackGuide(root, open) {
  for (const d of root.querySelectorAll("[data-gd]")) d.addEventListener("toggle", () => { open[d.open ? "add" : "delete"](d.dataset.gd); });
}
