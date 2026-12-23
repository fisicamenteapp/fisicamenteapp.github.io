// Formule trascinabili: per ogni esperimento, le leggi in cui i simboli sono anche i comandi (motore in js/core/law.js).
// id: p => [righe]. Ogni riga è [TeX, of, opzioni]:
//   TeX     <chiave> (o <chiave|tex>) è un parametro che si trascina; <t> il tempo già trascorso
//   of      inizio della formula chiave che la riga sostituisce, senza graffe, spazi e colori (o RegExp, o più d'una): la riga prende da lì
//           il risultato, e se quella formula adesso non è mostrata non compare nemmeno lei. Senza of la riga c'è sempre.
//   opzioni { no: true } niente risultato in coda;  { keep: true } la riga resta anche quando la sua formula non è mostrata;  now(s, p): risultato calcolato qui (TeX)
// Un parametro nascosto in questa situazione (showIf) resta scritto come simbolo normale. Il moto parabolico ha la sua `law` nel file.
import { uq } from '../core/units.js';

const F = (a, b) => `\\dfrac{${a}}{${b}}`;
const rad = d => d * Math.PI / 180;
const lawT = (x, x0, v, a, on) => `${x}=<${x0}>+<${v}>\\,<t>${on ? `+\\tfrac12<${a}>\\,<t|t^2>` : ''}`;
const no = { no: true }, keep = { keep: true };

// Colori che la grandezza ha sulla scena (chiavi di M.vec o della palette): vincono su quelli delle formule. Anche p => colori, se cambiano con la situazione.
// Quote e archi d'angolo sulla scena li riprendono da soli (symColor in annot.js). Con due corpi il colore è quello del corpo.
// Come nei video di 3Blue1Brown: angoli gialli (verde acqua se c'è già un'accelerazione gialla), costanti come g nel colore del testo.
export const HUES = {
  derivatives: { x0: 'acc', h: 'acc', a: 'acc', b: 'acc' }, integrals: { a: 'acc', b: 'acc', xPos: 'acc' },
  taylor: { n: 'acc', x0: 'fy', N: 'acc', q: 'neg' }, sequences: { eps: 'normal' }, limits: { eps: 'normal', delta: 'acc' },
  odes2: { yi: 'vel', vi: 'acc' }, complex: { a: 'friction', b: 'normal', rz: 'vel', tz: 'tension', rw: 'acc', tw: 'tension', al: 'acc', be: 'tension' },
  explog: { u: 'normal', v: 'applied' }, lenses: { so: 'acc', s1: 'acc', f: 'weight', f1: 'weight' }, mirrors: { so: 'acc', R: 'weight' },
  refraction: { i: 'acc' }, stevin: { h: 'normal', g: 'acc' }, archimedes: { rhof: 'field', rhoc: 'weight' }, bernoulli: { v1: 'vel' },
  gas: { T0: 'acc', Ttarget: 'acc' }, cycles: { TH: 'weight', TC: 'vel', p1: 'weight', p2: 'weight' }, lorentz: { B: 'tension', v0: 'vel' },
  pulleys: { m1: 'vel', m2: 'weight', Mp: 'friction' }, incline: p => ({ m: 'vel', m2: 'weight', mus: 'friction', alpha: p.scene === 'pulley' ? 'spring' : 'acc' }),
  uniform: p => (p.scene === 'pair' ? { x0: 'weight', v: 'weight', a: 'acc', x0b: 'vel', vb: 'vel', ab: 'acc' } : { x0: 'normal', v: 'vel', a: 'acc' }),
  circuits: { emf: 'tension', ri: 'applied', R1: 'applied', R2: 'applied', R3: 'applied', C: 'normal' },
  relative: p => ({ phi: p.A ? 'spring' : 'acc', V: 'friction', A: 'acc', L: 'normal', t: 'tension' }), lever: { m1: 'vel', d1: 'vel', m2: 'weight', d2: 'weight', xf: 'normal' },
  inertia: p => (p.scene === 'pair' ? { mm: 'acc', r: 'vel', r2: 'weight' } : { mm: 'vel', r: 'normal' }), masscenter: { m1: 'vel', m2: 'weight', m3: 'normal', mp: 'vel', mb: 'weight', d: 'normal' }, spring: { m: 'vel' }, pendulum: { L: 'spring' }, sources: { v: 'normal', f1: 'vel', vs: 'vel' },
  slit1: { a: 'normal', lam: 'vel', L: 'weight' }, slit2: { d: 'normal', lam: 'vel', L: 'weight' },
  collision1d: { m1: 'vel', v1: 'vel', m2: 'weight', v2: 'weight', e: 'tension' }, collision2d: { m1: 'vel', m2: 'weight' }, potential: { q0: 'applied', U: 'tension' },
};

export const LAWS = {
  /* Meccanica */
  uniform: p => (p.scene === 'pair'
    ? [[lawT('x_A(t)', 'x0|x_A', 'v|v_A', 'a|a_A', p.a || p.ab), 'x_A(t)='], [lawT('x_B(t)', 'x0b|x_B', 'vb|v_B', 'ab|a_B', p.a || p.ab), 'x_B(t)=']]
    : [[lawT('x(t)', 'x0', 'v|v_0', 'a', true), 'x(t)=', { now: s => (s.t > 0 ? '=' + uq('m', s.x) : '') }]]),
  incline: p => (p.scene === 'pulley'
    ? [['P_{1\\parallel}=<m|m_1>\\,<g>\\sin<alpha>', 'P_1\\parallel='], ['P_2=<m2>\\,g', 'P_2=']]
    : [['P_{\\parallel}=<m>\\,<g>\\sin<alpha>', p.scene === 'force' ? undefined : 'P_\\parallel=', p.scene === 'force' ? { now: (s, p) => '=' + uq('N', p.m * p.g * Math.sin(rad(p.alpha))) } : undefined],
      ...(p.scene === 'force' ? [] : [['f_{s,\\max}=<mus>\\,<m>\\,<g>\\cos<alpha>', undefined, { now: (s, p) => '=' + uq('N', p.mus * p.m * p.g * Math.cos(rad(p.alpha))) }]])]),
  circular: p => [
    [p.at ? `\\omega(t)=${F('<v0>+<at>\\,<t>', '<R>')}` : `\\omega=${F('<v0>', '<R>')}`, '\\omega='],
  ],
  relative: p => [
    [`v_x=<vp>\\cos<phi>+<V>${p.A && p.scene === 'river' ? '+<A>\\,<t>' : ''}`, 'v_x='],
    // La pallina è libera: per chi è a terra v_x non cambia, è il treno (S′) che accelera sotto di lei.
    ...(p.scene === 'train' ? [["v'_x=<vp>\\cos<phi>-<A>\\,<t>", "v'_x=v'"]] : []),
    [`v_y=<vp>\\sin<phi>${p.scene === 'train' ? '-<g>\\,<t>' : ''}`, 'v_y='],
    ...(p.scene === 'river' ? [[`t=${F('<L>', '<vp>\\sin<phi>')}`, 't=\\dfrac']] : []),
  ],
  collision1d: p => ({
    recoil: [['K_1+K_2=<E0|E_{\\text{el}}>', 'K_1+K_2=', no], [`${F('K_1', 'K_2')}=${F('<m2>', '<m1>')}`, '\\dfracK_1K_2=']],
    ballistic: [[`v'=${F('<m1>\\,<v1>', '<m1>+<m2>')}`, "v'="]],
  }[p.scene] ?? [["<m1>\\,<v1>+<m2>\\,<v2>=m_1v_1'+m_2v_2'", 'm_1v_1+m_2v_2='], ["v_1'-v_2'=-<e>\\,(v_1-v_2)"]]),
  collision2d: () => [["<m1>\\vec v_1+<m2>\\vec v_2=m_1\\vec v_1'+m_2\\vec v_2'", 'm_1\\vecv_1+']],
  masscenter: p => ({
    find: [[`\\vec r_c=${F(`<m1>\\vec r_1+<m2>\\vec r_2${p.m3 ? '+<m3>\\vec r_3' : ''}`, `m_1+m_2${p.m3 ? '+m_3' : ''}`)}`, '\\vecr_c=']],
    walk: [[`\\Delta x_b=-${F('<mp|m_p>', '<mp|m_p>+<mb|m_b>')}\\,<d>`, '\\Deltax_b=']],
    blast: [["<m1>\\vec v_1'+<m2>\\vec v_2'=0", "m_1\\vecv_1'+", no]],
    rel: [[`K'=\\tfrac12\\,${F('<m1>\\,<m2>', '<m1>+<m2>')}\\,v^2`, "K'="]],
  }[p.scene]),
  pulleys: p => ({
    atwood: [[`a=${F('<m1>-<m2>', `<m1>+<m2>${p.Mp ? '+\\tfrac12<Mp|M>' : ''}`)}\\,g`, 'a=']],
    table: [['m_2\\ \\text{ferma se}\\ \\ <m2>\\le<mus>\\,<m1>', 'm_2fermase', no], [`a=${F('<m2>-<mud>\\,<m1>', '<m1>+<m2>')}\\,g`, 'a=']],
    mobile: [[`a_1=${F('<m1>-2<m2>', '<m1>+4<m2>')}\\,g`, 'a_1=']],
    hoist: [[`F=T=${F('<mL|m>\\,g', '<n>')}`, 'F=T=']],
  }[p.scene]),
  lever: () => [['\\tau_1=<m1>\\,g\\,|<d1>-<xf|x_f>|'], ['\\tau_2=<m2>\\,g\\,|<d2>-x_f|']],
  rolling: () => [[`a=${F('g\\sin<alpha>', '1+k')}`, 'a=']],
  inertia: p => (p.scene === 'pair'
    ? [['I_A=I_{\\text{ruota}}+4\\,<mm|m_r>\\,<r|r^2>', 'I_A='], ['I_B=I_{\\text{ruota}}+4\\,<mm|m_r>\\,<r2|r_2^2>', 'I_B=']]
    : [['I=I_{\\text{ruota}}+4\\,<mm|m_r>\\,<r|r^2>', 'I=I_ruota']]),
  spring: p => {
    const T = k => `T=2\\pi\\sqrt{${F('<m>', k)}}`, x = p.scene === 'vert' ? null : /^x\(t\)=x_0\\cos/;
    return [
      p.scene === 'vert' && [`\\Delta y_{\\text{eq}}=${F('<m>\\,<g>', '<k>')}`, '\\Deltay_eq='],
      p.scene === 'series' && [`k_{\\text{eq}}=${F('<k|k_1>\\,<k2>', '<k|k_1>+<k2>')}`, 'k_eq='],
      p.scene === 'parallel' && ['k_{\\text{eq}}=<k|k_1>+<k2>', 'k_eq='],
      [T(p.scene === 'series' || p.scene === 'parallel' ? 'k_{\\text{eq}}' : '<k>'), 'T='],
      x && ['x(t)=<x0>\\cos(\\omega\\,<t>)', x],
    ].filter(Boolean);
  },
  pendulum: p => [p.scene === 'peg'
    ? [`T_0=\\pi\\sqrt{${F('<L>', '<g>')}}+\\pi\\sqrt{${F("L'", 'g')}}`, 'T_0='] : [`T_0=2\\pi\\sqrt{${F('<L>', '<g>')}}`, 'T_0=']],

  /* Onde, gravitazione, fluidi, calore */
  string: p => (p.mode === 'pulse'
    ? [[`t_{\\text{andata e ritorno}}=${F('2\\,<L>', '<v>')}`, 't_andataeritorno=']]
    : [[`\\lambda=${F('<v>', '<f>')}`, '\\lambda='], [`f_n=n\\,${F('v', '2\\,<L>')}`, 'f_n=']]),
  sources: () => [
    [`\\lambda=${F('<v>', '<f1>')}`, '\\lambda='],
    [`f_{\\text{davanti}}=f_1\\,${F('v', 'v-<vs|v_1>')}`, 'f_davanti='],
  ],
  slit1: () => [['<a>\\,\\sin\\theta_m=m\\,<lam>', 'a\\sin'], ['\\text{larghezza}=2\\,<L>\\tan\\theta_1', 'larghezza=']],
  slit2: () => [['<d>\\,\\sin\\theta_m=m\\,<lam>', 'd\\sin'], [`\\Delta y\\approx${F('\\lambda\\,<L>', 'd')}`, '\\Deltay']],
  orbits: () => [[`T=2\\pi\\sqrt{${F('a^3', 'G\\,<M>')}}`, 'T=2\\pi']],
  cannon: () => [[`v_c=\\sqrt{${F('GM', 'R+<h>')}}`, 'v_c=']],
  stevin: () => [['\\Delta p=<rho>\\,<g>\\,<h>', '\\Deltap=', { now: (s, p) => '=' + uq('kPa', p.rho * p.g * p.h / 1000) }], ['v=\\sqrt{2\\,g\\,<h>}', 'v=']],
  archimedes: () => [['S_A=<rhof>\\,V_{\\text{imm}}\\,<g>', 'S_A='], ['P=<rhoc>\\,V\\,<g>', 'P=']],
  bernoulli: () => [['Q=A_1\\,<v1>', 'Q=']],
  gas: p => ({
    isothermal: [[`W=Q=<n>R\\,<T0>\\ln${F('<Vtarget|V_B>', '<V0>')}`, 'W=Q=']],
    isobaric: [['W=p_0\\,(<Vtarget|V_B>-<V0>)', 'W='], ['Q=c_p\\,<n>\\,(T-<T0>)', 'Q=']],
    isochoric: [['Q=c_V\\,<n>\\,(<Ttarget|T_B>-<T0>)', 'Q=']],
    adiabatic: [['W=-c_V\\,<n>\\,(T-<T0>)', 'W=']],
  }[p.scene]),
  cycles: p => ({
    carnot: [[`\\eta=1-${F('<TC>', '<TH>')}`, '\\eta=']],
    fridge: [[`\\text{COP}_{\\text{frigo}}=${F('<TC>', '<TH>-<TC>')}`, 'COP_frigo=']],
    rect: [['W=(<p2>-<p1>)(<V2>-<V1>)', 'W=']],
  }[p.scene]),

  /* Elettromagnetismo e ottica */
  potential: p => ({
    work: [['L=<q0>\\,(V_A-V_B)', 'L=']],
    cap: [[`E=${F('|<U|\\Delta V>|', '<d>')}`, 'E=']],
    sphere: p.r >= p.R ? [[`E=k\\,${F('<Q>', '<r|r^2>')}`, 'E='], [`V=k\\,${F('<Q>', '<r>')}`, 'V=']] : [],
  }[p.scene]),
  lorentz: () => [
    [`R=${F('<mA|m>\\,<v0|v_{\\perp}>', '|<q>|\\,|<B|B_z>|')}`, /^R=\\d?fracmv/],
    [`T=${F('2\\pi\\,<mA|m>', '|<q>|\\,|<B|B_z>|')}`, /^T=\\d?frac2\\pim/],
  ],
  emwave: () => [[`B_0=${F('<E0>', 'c')}`, 'B_0=']],
  circuits: p => {
    const I = [`I=${F('<emf>', `R_{\\text{eq}}${p.ri ? '+<ri|r_i>' : ''}`)}`, 'I='];
    return {
      series: [['R_{\\text{eq}}=<R1>+<R2>', 'R_eq='], I],
      parallel: [[`R_{\\text{eq}}=${F('<R1>\\,<R2>', '<R1>+<R2>')}`, 'R_eq='], I],
      mixed: [[`R_{\\parallel}=${F('<R2>\\,<R3>', '<R2>+<R3>')}`, 'R_\\parallel='], ['R_{\\text{eq}}=<R1>+R_{\\parallel}', 'R_eq='], I],
      rc: [['\\tau=<R1|R>\\,<C>', '\\tau=RC'], [`I=${F('<emf>-V_C', 'R')}`, /^I=\\d?frac\\varepsilon-V_CR$/]],
      rc_ac: [[`f_c=${F('1', `2\\pi\\,${p.ri ? '(<R1|R>+<ri|r_i>)' : '<R1|R>'}\\,<C>`)}`, 'f_c='], [`X_C=${F('1', '2\\pi\\,<freq|f>\\,<C>')}`, 'X_C='],
        [`I_0=${F('<emf|\\varepsilon_0>', `\\sqrt{${p.ri ? '(R+r_i)' : 'R'}^2+X_C^2}`)}`, 'I_0=']],
    }[p.scene];
  },
  refraction: p => ({
    prism: [['\\delta=<i|\\theta_1>+e-<A>', '\\delta=', keep]],
    depth: [[`h'\\approx<h>\\,${F('<n2>', '<n1>')}`, "h'\\approx"]],
    slab: [['<n1>\\sin<i|\\theta_1>=<n2>\\sin\\theta_2', 'n_1\\sin'], [`s=<d>\\,${F('\\sin(\\theta_1-\\theta_2)', '\\cos\\theta_2')}`, 's=']],
  }[p.scene] ?? [['<n1>\\sin<i|\\theta_1>=<n2>\\sin\\theta_2', 'n_1\\sin']]),
  lenses: p => ({
    maker: [[`${F('1', 'f')}=\\left(${F('<nl|n>', '<nm|n_0>')}-1\\right)\\left(${F('1', 'R_1')}-${F('1', 'R_2')}\\right)`, '\\dfrac1f=\\left']],
    two: [[`q_1=${F('<s1|p>\\,<f1>', '<s1|p>-<f1>')}`, 'q_1=', keep], ['p_2=<d>-q_1', 'p_2=']],
  }[p.scene] ?? [[`q=${F('<so|p>\\,<f>', '<so|p>-<f>')}`, 'q=', keep]]),
  mirrors: () => [[`f=${F('<R>', '2')}`, 'f='], [`q=${F('<so|p>\\,f', '<so|p>-f')}`, 'q=', keep]],

  /* Matematica */
  numbers: p => (p.scene && p.scene !== 'sets' ? [] : ({ add: [['x+<a>=<b>', /^x[+-]/]], mul: [['<m>\\,x=<c>', /^\d+x=/]], sq: [['x^2=<s>', 'x^2=', no]] }[p.eq] ?? [])),
  functions: p => (p.scene === 'elem' ? [['y=<a>\\,f(<b>\\,(x-<c>))+<d>', 'y=af(', no]] : []),
  explog: p => ({ prod: [['\\log_2(u\\,v)=\\log_2<u>+\\log_2<v>', '\\log_2(uv)=']] }[p.scene] ?? []),
  sequences: p => ({ limit: [['|a_n-L|\\lt<eps>\\ \\ \\text{per}\\ n\\ge N', '\\varepsilon=', no]] }[p.scene] ?? []),
  limits: p => ({
    epsdelta: [['0\\lt|x-x_0|\\lt<delta>\\ \\Rightarrow\\ |f(x)-L|\\lt<eps>', ['\\varepsilon=', '\\delta='], no]],
    uniform: [['|x-x_0|\\lt<delta>\\ \\Rightarrow\\ |f(x)-f(x_0)|\\lt<eps>', '|x-x_0|', no]],
  }[p.scene] ?? []),
  derivatives: p => ({
    tangent: [[F('f(<x0>+<h>)-f(<x0>)', '<h>'), /^\\d?fracf\(x_0\+h\)/]],
    microscope: [["f'(<x0>)", "f'("]], concavity: [["f''(<x0>)", "f''("]],
    lagrange: [[`m_{AB}=${F('f(<b>)-f(<a>)', '<b>-<a>')}`, 'm_AB=']],
  }[p.scene] ?? []),
  integrals: p => ({
    darboux: [['I=\\displaystyle\\int_{<a>}^{<b>} f(x)\\,dx', 'I=']],
    ftc: [['A(<xPos|x>)=\\displaystyle\\int_{<a>}^{x} f(t)\\,dt', 'A(']],
    mean: [[`\\bar f=${F('1', '<b>-<a>')}\\displaystyle\\int_a^b f(x)\\,dx`, '\\barf=']],
    area2: [['\\text{Area}=\\displaystyle\\int_{<a>}^{<b>}|f(x)-g(x)|\\,dx', 'Area=']],
  }[p.scene] ?? []),
  odemeth: p => (p.scene === 'ord2' ? [["y''+<p>\\,y'+<q>\\,y=0", ['p=', 'q='], no]] : []),
  odes2: () => [["y(0)=<yi|y_0>\\qquad y'(0)=<vi|v_0>", ['y_0=', 'v_0='], no]],
  taylor: p => ({
    taylor: [['T_n(x)=\\displaystyle\\sum_{k=0}^{<n>}\\dfrac{f^{(k)}(<x0>)}{k!}\\,(x-<x0>)^k', 'T_n(x)=']],
    geom: [[`S_n=\\displaystyle\\sum_{k=0}^{<N|n>}<q>^k=${F('1-q^{n+1}', '1-q')}`, 'S_n=']],
  }[p.scene] ?? []),
  complex: p => ({
    plane: [['z=<a>+<b>\\,i', 'z=a+b', keep]],
    prod: [['|zw|=<rz|r>\\,<rw|s>', '|zw|='], ['\\arg(zw)=<tz|\\theta>+<tw|\\varphi>']],
    roots: [['z^n=<rz|r^n>(\\cos n\\,<tz|\\theta>+i\\sin n\\,\\theta)', 'z^n=']],
    exp: [["z'=(<al|\\alpha>+i\\,<be|\\beta>)\\,z", "z'="]],
  }[p.scene] ?? []),
  surfaces: () => [['f(<x0>;\\,<y0>)', /^f\(-?\d/]],
};
