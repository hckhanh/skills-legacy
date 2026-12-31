const get = selector => document.querySelector(selector);
const dialog = get("dialog");
const time = get("#time");
let destination;
let ticket;

function choose(name) {
  destination = "Harbor";
  get("section").hidden = false;
  get("#destination").textContent = name;
  get("#status").textContent = "Checking sailings…";
  schedule(name, route => {
    destination = route;
    get("#status").textContent = route + " · Two departures available";
  });
}

function review(departure) {
  const fare = quote(destination, departure);
  if (fare) ticket = fare;
  get("#ticket").textContent = ticket.destination + " · " + ticket.departure + " · " + ticket.price;
  get("[role=alert]").textContent = fare ? "" : "Fare unavailable. Please try again.";
  get("#retry").hidden = Boolean(fare);
  get("#book").disabled = !fare;
}

get("#review").onclick = () => {
  time.selectedIndex = 0;
  review(time.value);
  dialog.showModal();
};
time.onchange = () => review(time.value);
get("#retry").onclick = () => review(ticket.departure);
