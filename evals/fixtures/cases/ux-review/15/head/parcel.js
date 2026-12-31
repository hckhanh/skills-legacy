const bench = new URLSearchParams(location.search).get("view") === "bench";
document.querySelector("main").classList.toggle("bench", bench);
document.querySelector("h1").textContent = bench ? "Packing bench" : "Orders";

const home = { address: "14 Pine Road", rate: "£4.20" };
const pickup = { address: "West Station · Locker 6", rate: "£2.60" };
const locker = document.querySelector("#locker");
const actions = document.querySelector("section");
const output = document.querySelector("output");
const dialog = document.querySelector("dialog");
const quote = dialog.querySelector("p");
let timer;

function postage(service) {
  quote.textContent = "Calculating postage…";
  dialog.showModal();
  if (service === home) {
    quote.textContent = service.rate;
    return;
  }
  timer = setTimeout(() => {
    quote.textContent = service.rate;
    render(service.rate);
  }, 950);
}

function button(label, show) {
  const control = document.createElement("button");
  control.textContent = label;
  control.onclick = show;
  return control;
}

function render(rate) {
  const service = locker.checked ? pickup : home;
  output.textContent = "";
  actions.replaceChildren(
    button("Destination", () => { output.textContent = bench ? home.address : service.address; }),
    button(rate ? `Postage ${rate}` : "Postage", () => postage(service)),
    button("Contents", () => { output.textContent = "Two notebooks"; }),
  );
}

dialog.onclose = () => clearTimeout(timer);
locker.onchange = () => render();
render();
