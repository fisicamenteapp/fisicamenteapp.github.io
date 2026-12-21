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
import lever from './lever.js';
import rolling from './rolling.js';
import inertia from './inertia.js';
import angmom from './angmom.js';
import orbits from './orbits.js';
import cannon from './cannon.js';
import gfield from './gfield.js';
import threebody from './threebody.js';
import stevin from './stevin.js';
import archimedes from './archimedes.js';
import bernoulli from './bernoulli.js';
import gas from './gas.js';
import cycles from './cycles.js';
import functions from './functions.js';
import limits from './limits.js';
import derivatives from './derivatives.js';
import integrals from './integrals.js';
import taylor from './taylor.js';
import sequences from './sequences.js';
import surfaces from './surfaces.js';

// Mappa dei moduli. Le voci senza esperimenti compaiono come "in arrivo".
export const AREAS = [
  { id: 'lab', title: 'Laboratorio', experiments: [board, builder], soon: [] },
  { id: 'meccanica', title: 'Meccanica del punto', experiments: [uniform, projectile, incline, circular, relative], soon: [] },
  { id: 'sistemi', title: 'Sistemi e urti', experiments: [collision1d, collision2d], soon: ['Centro di massa', 'Carrucole e funi'] },
  { id: 'rigido', title: 'Corpo rigido', experiments: [lever, rolling, inertia, angmom], soon: [] },
  { id: 'oscillazioni', title: 'Oscillazioni e onde', experiments: [spring, pendulum, string, sources, slit1, slit2], soon: [] },
  { id: 'gravitazione', title: 'Gravitazione', experiments: [orbits, cannon, gfield, threebody], soon: [] },
  { id: 'fluidi', title: 'Fluidi', experiments: [stevin, archimedes, bernoulli], soon: [] },
  { id: 'termo', title: 'Termodinamica', experiments: [gas, cycles], soon: [] },
  { id: 'em', title: 'Elettromagnetismo', experiments: [charges, potential, bfield, lorentz, emwave, circuits], soon: [] },
  { id: 'ottica', title: 'Ottica geometrica', experiments: [refraction, lenses], soon: [] },
  { id: 'analisi1', subject: 'matematica', title: 'Analisi 1', experiments: [functions, limits, derivatives, integrals, taylor, sequences], soon: [] },
  { id: 'analisi2', subject: 'matematica', title: 'Analisi 2', experiments: [surfaces], soon: ['Gradiente e derivate direzionali', 'Campi vettoriali e integrali'] },
];

export function findExperiment(id) {
  for (const a of AREAS) for (const e of a.experiments) if (e.id === id) return { exp: e, area: a };
  const a = AREAS[0];
  return { exp: a.experiments[0], area: a };
}
