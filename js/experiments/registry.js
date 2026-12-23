import uniform from './uniform.js';
import projectile from './projectile.js';
import incline from './incline.js';
import builder from './builder.js';
import board from './board.js';
import charges from './charges.js';
import bfield from './bfield.js';
import lorentz from './lorentz.js';
import emwave from './emwave.js';
import potential from './potential.js';
import circuits from './circuits.js';
import refraction from './refraction.js';
import lenses from './lenses.js';
import circular from './circular.js';
import relative from './relative.js';
import spring from './spring.js';
import pendulum from './pendulum.js';
import string from './string.js';
import sources from './sources.js';
import slit1 from './slit1.js';
import slit2 from './slit2.js';
import collision1d from './collision1d.js';
import collision2d from './collision2d.js';
import masscenter from './masscenter.js';
import pulleys from './pulleys.js';
import lever from './lever.js';
import rolling from './rolling.js';
import inertia from './inertia.js';
import angmom from './angmom.js';
import orbits from './orbits.js';
import cannon from './cannon.js';
import gfield from './gfield.js';
import threebody from './threebody.js';
import stars from './stars.js';
import stevin from './stevin.js';
import archimedes from './archimedes.js';
import bernoulli from './bernoulli.js';
import gas from './gas.js';
import cycles from './cycles.js';
import numbers from './numbers.js';
import functions from './functions.js';
import limits from './limits.js';
import derivatives from './derivatives.js';
import integrals from './integrals.js';
import odemeth from './odemeth.js';
import odes from './odes.js';
import taylor from './taylor.js';
import explog from './explog.js';
import trig from './trig.js';
import mirrors from './mirrors.js';
import odes2 from './odes2.js';
import expderiv from './expderiv.js';
import sequences from './sequences.js';
import complex from './complex.js';
import surfaces from './surfaces.js';

// Mappa dei moduli. Le voci senza esperimenti compaiono come "in arrivo".
export const AREAS = [
  { id: 'lab', title: 'Laboratorio', experiments: [board, builder], soon: [] },
  { id: 'meccanica', title: 'Meccanica del punto', experiments: [uniform, projectile, incline, circular, relative], soon: [] },
  { id: 'sistemi', title: 'Sistemi e urti', experiments: [collision1d, collision2d, masscenter, pulleys], soon: [] },
  { id: 'rigido', title: 'Corpo rigido', experiments: [lever, rolling, inertia, angmom], soon: [] },
  { id: 'oscillazioni', title: 'Oscillazioni e onde', experiments: [spring, pendulum, string, sources, slit1, slit2], soon: [] },
  { id: 'gravitazione', title: 'Gravitazione', experiments: [orbits, cannon, gfield, threebody, stars], soon: [] },
  { id: 'fluidi', title: 'Fluidi', experiments: [stevin, archimedes, bernoulli], soon: [] },
  { id: 'termo', title: 'Termodinamica', experiments: [gas, cycles], soon: [] },
  { id: 'em', title: 'Elettromagnetismo', experiments: [charges, potential, bfield, lorentz, emwave, circuits], soon: [] },
  { id: 'ottica', title: 'Ottica geometrica', experiments: [refraction, lenses, mirrors], soon: [] },
  { id: 'analisi1', subject: 'matematica', title: 'Analisi 1', experiments: [numbers, functions, explog, trig, sequences, limits, derivatives, expderiv, integrals, odemeth, odes, odes2, taylor, complex], soon: [] },
  { id: 'analisi2', subject: 'matematica', title: 'Analisi 2', experiments: [surfaces], soon: ['Gradiente e derivate direzionali', 'Campi vettoriali e integrali'] },
];

// Percorso di matematica: le tappe seguono l'ordine del registro; qui solo nome breve e filo del discorso.
const STEPS = {
  numbers: ['Numeri', 'i punti della retta'],
  functions: ['Funzioni', 'a ogni x una sola y'],
  explog: ['Esponenziali', 'crescere moltiplicando'],
  trig: ['Goniometria', 'girare e ricominciare'],
  sequences: ['Successioni', 'avvicinarsi a passi'],
  limits: ['Limiti', 'avvicinarsi senza salti'],
  derivatives: ['Derivate', 'il limite delle pendenze'],
  expderiv: ['eˣ e seno', 'le loro derivate'],
  integrals: ['Integrali', 'il limite delle somme'],
  odemeth: ['Metodi', 'riconoscere e risolvere'],
  odes: ['Primo ordine', 'una pendenza per punto'],
  odes2: ['Secondo ordine', 'molle e attrito'],
  taylor: ['Serie', 'somme senza fine'],
  complex: ['Complessi', 'girare con un numero'],
  surfaces: ['Superfici', 'da una a due variabili'],
};
export const mathPath = () => AREAS.filter(a => a.subject === 'matematica').flatMap(a => a.experiments)
  .map(e => ({ id: e.id, name: STEPS[e.id]?.[0] ?? e.title, line: STEPS[e.id]?.[1] ?? '' }));

export function findExperiment(id) {
  for (const a of AREAS) for (const e of a.experiments) if (e.id === id) return { exp: e, area: a };
  const a = AREAS[0];
  return { exp: a.experiments[0], area: a };
}
