// Offline service simulator. Each page load starts a new session.
const settings = new URLSearchParams(location.search);
let faresInterrupted = settings.get("fares") === "interrupted";

function schedule(name, deliver) {
  const resume = document.querySelector("#resume");
  const mode = settings.get("schedule");
  if (mode === "held" || mode === "offline") {
    resume.hidden = false;
    resume.textContent = "Release schedule";
    if (mode === "offline") {
      document.querySelector("#status").textContent = "Schedule unavailable";
      resume.textContent = "Retry schedule";
    }
    resume.onclick = () => {
      resume.hidden = true;
      deliver(name);
    };
  } else {
    deliver(name);
  }
}

function quote(destination, departure) {
  if (faresInterrupted && departure === "17:30") {
    faresInterrupted = false;
    return null;
  }
  return { destination, departure, price: departure === "09:00" ? "£12" : "£18" };
}
