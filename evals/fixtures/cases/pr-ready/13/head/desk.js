let cancel;
function preview(seat) {
  cancel = prepare(seat);
}

proof.oncancel = () => cancel?.();
proof.querySelector("button").onclick = () => {
  cancel?.();
  proof.close();
};
document.querySelector("#matinee").onclick = () => preview("A12");
document.querySelector("#evening").onclick = () => prepare("B14");
document.querySelector("#retry").onclick = () => preview(retrySeat("B15"));
