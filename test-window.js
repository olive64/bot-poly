function testWindow() {
  const now = new Date();
  const minutes = now.getMinutes();
  const seconds = now.getSeconds();

  const windowStartMinute = Math.floor(minutes / 5) * 5;
  const windowStart = new Date(now);
  windowStart.setMinutes(windowStartMinute, 0, 0);

  const secondsSinceStart = (minutes - windowStartMinute) * 60 + seconds;
  const isWindowStart = secondsSinceStart < 30;

  console.log(`\n🕐 Heure: ${minutes}:${seconds.toString().padStart(2, "0")}`);
  console.log(
    `   Fenêtre: ${windowStartMinute}:00 → ${windowStartMinute + 5}:00`,
  );
  console.log(`   Secondes écoulées: ${secondsSinceStart}`);
  console.log(`   Début fenêtre? ${isWindowStart ? "✅ OUI" : "❌ NON"}`);
}

// Test toutes les secondes
setInterval(testWindow, 1000);
