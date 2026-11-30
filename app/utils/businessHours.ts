// Horario de atención: Miércoles a Domingo, 6:00 PM – 11:00 PM (hora Perú, UTC-5)
// Dominios de staging: siempre abiertos
const ALWAYS_OPEN_DOMAINS = ["santo-dilema-iota.vercel.app", "localhost", "127.0.0.1"];

export function isBusinessOpen(): boolean {
  // PAUSA MANUAL ACTIVA — pedidos desactivados temporalmente
  // Para reactivar: eliminar esta línea y descomentar la lógica de horario
  return false;

  // if (typeof window !== "undefined" && ALWAYS_OPEN_DOMAINS.some(d => window.location.hostname.includes(d))) {
  //   return true;
  // }
  // const peruDate = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Lima" }));
  // const day  = peruDate.getDay();
  // const hour = peruDate.getHours();
  // const isOpenDay  = [0, 3, 4, 5, 6].includes(day);
  // const isOpenHour = hour >= 18 && hour < 23;
  // return isOpenDay && isOpenHour;
}

export function getNextOpenMessage(): string {
  const peruDate = new Date(
    new Date().toLocaleString("en-US", { timeZone: "America/Lima" })
  );
  const day  = peruDate.getDay();
  const hour = peruDate.getHours();

  const openDays = [0, 3, 4, 5, 6];
  const dayNames = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

  // Día de apertura pero aún no son las 6 PM
  if (openDays.includes(day) && hour < 18) {
    return "Hoy abrimos a las 6:00 PM";
  }

  // Buscar el próximo día de apertura
  let daysAhead = 1;
  let nextDay = (day + daysAhead) % 7;
  while (!openDays.includes(nextDay) && daysAhead <= 7) {
    daysAhead++;
    nextDay = (day + daysAhead) % 7;
  }

  if (daysAhead === 1) return "Mañana abrimos a las 6:00 PM";
  return `Abrimos el ${dayNames[nextDay]} a las 6:00 PM`;
}
