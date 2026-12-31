const details = {
  Time: "18:40",
  Notes: "Director Q&A follows the film.",
  Venue: "Riverside Cinema · Screen 2",
};

for (const [label, detail] of Object.entries(details)) {
  const button = document.createElement("button");
  button.textContent = label;
  button.onclick = () => { document.querySelector('[role="status"]').textContent = detail; };
  document.querySelector(".actions").append(button);
}
