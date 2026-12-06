import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setStartsFromSchedule } from './schedule-board.ts';

const row = (time: string, label: string) => ({ time, label });

test('set starts come from the rows after Doors, not soundchecks', () => {
  const schedule = [
    row('5:00pm', 'Radiator Girl soundcheck'),
    row('6:30pm', 'Larry Wish Band'),
    row('7:00pm', 'Doors'),
    row('7:30–8:00pm', 'Larry Wish Band'),
    row('8:15–8:45pm', 'Cool Nel D (line check)'),
    row('9–9:45pm', 'Radiator Girl set'),
    row('11:00pm', 'House clear'),
  ];
  assert.deepEqual(
    setStartsFromSchedule(schedule, [['Radiator Girl'], ['cool nel d'], ['The Larry Wish Band']]),
    ['9:00pm', '8:15pm', '7:30pm']
  );
});

test('matches the billed or own name, and never part of a name', () => {
  const schedule = [row('7pm', 'Doors'), row('8pm', 'Yellow Ostrich'), row('9pm', 'Lent merch table'), row('10pm', 'A (solo)')];
  assert.deepEqual(
    setStartsFromSchedule(schedule, [['Alex (Yellow Ostrich)', 'Yellow Ostrich'], ['Lent'], ['A (solo)']]),
    ['8:00pm', null, '10:00pm']
  );
  assert.deepEqual(setStartsFromSchedule([], [['Lent']]), [null]);
});
