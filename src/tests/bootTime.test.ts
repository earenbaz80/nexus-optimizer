import { describe, expect, it } from 'vitest';
import { parseBootEventsXml, parseBootTimeLine } from '../shared/bootTime.js';

const XML = `<Events>
<Event xmlns='http://schemas.microsoft.com/win/2004/08/events/event'>
<System><EventID>100</EventID><TimeCreated SystemTime='2026-12-10T08:15:30.1234567Z'/></System>
<EventData><Data Name="BootTime">23456</Data><Data Name="MainPathBootTime">12000</Data></EventData>
</Event>
<Event xmlns='http://schemas.microsoft.com/win/2004/08/events/event'>
<System><EventID>100</EventID><TimeCreated SystemTime='2026-12-11T09:30:00.0000000Z'/></System>
<EventData><Data Name="BootTime">19876</Data><Data Name="MainPathBootTime">9000</Data></EventData>
</Event>
</Events>`;

describe('parseBootTimeLine', () => {
  it('lee el campo en milisegundos', () => {
    expect(parseBootTimeLine('23456')).toBe(23456);
    expect(parseBootTimeLine(1500)).toBe(1500);
  });

  it('rechaza lo que no es un número válido', () => {
    expect(parseBootTimeLine('')).toBeNull();
    expect(parseBootTimeLine('12 s')).toBeNull();
    expect(parseBootTimeLine('-4')).toBeNull();
    expect(parseBootTimeLine(null)).toBeNull();
  });
});

describe('parseBootEventsXml', () => {
  it('devuelve una muestra por evento, de la más nueva a la más vieja', () => {
    const samples = parseBootEventsXml(XML);
    expect(samples).toHaveLength(2);
    expect(samples[0].durationMs).toBe(19876);
    expect(samples[0].startedAt).toBe('2026-12-11T09:30:00.000Z');
    expect(samples[1].durationMs).toBe(23456);
  });

  it('no inventa muestras sin eventos', () => {
    expect(parseBootEventsXml('')).toEqual([]);
    expect(parseBootEventsXml('<Events></Events>')).toEqual([]);
  });

  it('saltea un evento sin el campo BootTime', () => {
    const broken = `<Event><System><TimeCreated SystemTime='2026-12-11T09:30:00Z'/></System>
      <EventData><Data Name="MainPathBootTime">9000</Data></EventData></Event>`;
    expect(parseBootEventsXml(broken)).toEqual([]);
  });
});

describe('parseBootEventsXml con el nombre entre corchetes', () => {
  it('acepta comillas dobles en los atributos', () => {
    const double = `<Event><System><TimeCreated SystemTime="2026-12-11T09:30:00Z"/></System>
      <EventData><Data Name="BootTime">7777</Data></EventData></Event>`;
    expect(parseBootEventsXml(double)).toEqual([
      { startedAt: '2026-12-11T09:30:00.000Z', durationMs: 7777 }
    ]);
  });
});
