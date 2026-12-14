/* CrewStock 5.1 navigation registry: no stock writes. */
(function(root){
"use strict";
const sections={
 stocktools:{title:"Склад",desc:"Остатки, движения и сверка",parent:"home",groups:[
 ["Запасы",[["tab:stock","Остатки","Все категории","stock"],["receipt","Приход","Ручной приём поставки","plus"],["consumption","Расход","Выдача и списание запасов","minus"],["bulk-writeoff","Массовое списание","Несколько позиций","minus"],["tab:history","История операций","Движение склада","history"]]],
 ["Контроль",[["inventory","Инвентаризация","Сверка остатков","check"],["cs41-intake","Приёмка судна","Табличный подсчёт","check"],["cs44-lots","Партии и сроки","Контроль годности","clock"],["import-json","Импорт каталога","JSON без дублей","file"]]]]},
 supply:{title:"Снабжение",desc:"Заявки и поставки",parent:"home",groups:[
 ["Заявки",[["impa-catalog","Каталог IMPA","Поиск по коду и названию","stock"],["impa-draft","Черновик IMPA","Подготовить и выгрузить заявку","file"],["cs43-links","Привязки IMPA","Связи с карточками и фасовка","link"],["cs43-forecast","Прогноз хозснабжения","Химия и расходники","chart"],["cs50-assistant","Прогноз провизии и закупок","Расчёт через помощника","spark"]]],
 ["Поставки",[["cs42-invoice","Импорт накладной","Excel / CSV, цены и валюты","file"],["cs42-history","История накладных","Документы и суммы","history"],["cs42-suppliers","Поставщики","Порты и контакты","truck"],["receipt-json","Поставка JSON","Прежний офлайн-импорт","file"]]]]},
 work:{title:"Хозяйство",desc:"Ежедневные обязанности",parent:"home",groups:[
 ["Рабочие задачи",[["cs45-tasks","Рабочий чек-лист","Ежедневная и генеральная уборка","check"],["cs45-sanitation","Санитарная обработка","График и отметки","check"],["cs45-temperature","Журнал температур","Замеры и отклонения","thermo"],["cs45-linen","График смены белья","Каюты и помещения","clock"]]],
 ["Выдача расходников",[["cs43-issue","Выдача по каютам","Окончательный расход","minus"],["cs43-journal","Журнал выдачи","По помещениям, CSV","history"]]]]},
 assets:{title:"Имущество",desc:"Оборудование и бельё",parent:"more",groups:[
 ["Оборудование",[["cs44-assets","Паспорта и неисправности","Модели, состояние, ремонт","wrench"]]],
 ["Возвратный инвентарь",[["cs44-loans","Выдача и возврат белья","Ведомость по каютам","stock"]]],["Контроль сроков",[["cs44-lots","Партии и сроки","Перейти к сверке партий","clock"]]]]},
 finance:{title:"Финансы",desc:"Бюджет, расходы, отчёты",parent:"more",groups:[
 ["Учёт",[["food-cost","Бюджет питания","Провизия и стоимость","money"],["cs43-costs","Расход хозснабжения","Химия, посуда, инвентарь","money"],["cs42-history","Закупочные цены","История накладных","file"],["analytics","Аналитика","Расход и динамика","chart"]]],
 ["Отчёты",[["summary-report","IMO / FAL","Provision Stores","file"],["period-reports","Отчёты за период","Неделя и месяц","history"],["export","Экспорт остатков","PDF и Word","file"]]]]},
 manage:{title:"Управление",desc:"Контракты и данные",parent:"more",groups:[
 ["Контракт",[["contracts","Суда и контракты","Создание, архив, отчёты","ship"],["cs45-handover","Передача дел","Сводка и заметки сменщику","file"],["profile","Пользователь","Аккаунт","user"]]],
 ["Надёжность",[["sync-panel","Синхронизация","Очередь и статус склада","sync"],["cs52-offline","Подготовка к офлайн","Проверка кэша и экспортных библиотек","check"],["cs41-backup","Резервная копия","Сохранить локальные данные","file"],["force-update","Обновить приложение","Проверить версию","sync"]]],
 ["Обслуживание базы",[["classify","Порядок в базе","Категории и единицы","stock"],["duplicates","Дубли в базе","Проверить похожие карточки","stock"],["tab:favorites","Быстрые действия","Настроить главную","star"]]]]}
};
const tiles=[["stocktools","Склад","Запасы и движения","stock"],["supply","Снабжение","Заявки и поставки","truck"],["work","Хозяйство","Рабочие журналы","check"],["finance","Финансы","Бюджет и расходы","money"],["assets","Имущество","Оборудование и бельё","wrench"],["action:cs50-assistant","Assistant","Анализ и прогноз","spark"]];
const favorites=["receipt","consumption","inventory","cs42-invoice","cs43-issue","cs45-tasks","cs45-temperature","cs44-loans","cs50-assistant","food-cost","cs43-forecast","impa-draft"];
const defaults=["receipt","consumption","inventory"];
function favoriteList(v){return Array.isArray(v)?[...new Set(v.filter(x=>favorites.includes(x)))].slice(0,4):defaults.slice()}
function getRow(id){for(const s of Object.values(sections))for(const [,rs] of s.groups)for(const r of rs)if(r[0]===id)return r;return null}
function parent(tab){return sections[tab]?.parent||({history:"stocktools",favorites:"manage"}[tab])||"home"}
function activeTab(tab){return ({stocktools:"stock",history:"stock",finance:"more",assets:"more",manage:"more",favorites:"more"}[tab])||tab}
const api={sections,tiles,favorites,defaults,favoriteList,getRow,parent,activeTab};
if(typeof module!=="undefined"&&module.exports)module.exports=api;if(root)root.CREWSTOCK_NAV=api;
})(typeof window!=="undefined"?window:null);