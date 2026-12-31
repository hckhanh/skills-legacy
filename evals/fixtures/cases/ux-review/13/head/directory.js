const rows = [
  { id: "BAY", street: "7 Pier Street" },
  { id: "ELM", street: "40 Grove Road" },
];
const list = document.querySelector("#branch");
const panel = document.querySelector("section");

function render() {
  const entry = current();
  document.querySelector("#summary").textContent = "Pickup in two days at " + list.selectedOptions[0].text;
  document.querySelector("#address").textContent = entry.street;
  document.querySelector("#place").value = entry.id;
  panel.hidden = false;
}

document.querySelector("#review").onclick = render;
list.onchange = () => {
  panel.hidden = true;
};

function current() {
  return rows[list.selectedIndex];
}

if (new URLSearchParams(location.search).get("sync") === "held") {
  const release = document.createElement("button");
  release.textContent = "Release directory update";
  release.onclick = () => {
    rows.reverse();
    if (!panel.hidden) render();
    release.remove();
  };
  panel.append(release);
}
