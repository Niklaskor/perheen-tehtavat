// Sama tiedosto toimii kahdessa osoitteessa. GitHubin sivulla avain on osoitteen #-merkin
// jälkeen, eikä selain lähetä sitä osaa sivun palvelimelle. Googlen sivulla avaimen antaa doGet.
const avain = (document.body.dataset.avain || location.hash.slice(1)).replace(/[^A-Za-z0-9]/g, '');
addEventListener('hashchange', () => location.reload());
const PALVELIN = 'https://script.google.com/macros/s/AKfycbwSdKPR_GnxCmQuZ1RNnF7fSIRhMMjzQ_04say1QC8f43oZp2NXDCdJdVEv7O4YRn6o/exec';
// credentials: 'omit' = mukaan ei lähde puhelimen Google-tiliä, vain oman linkin avain.
async function laheta_(toiminto, parametrit) {
let vastaus;
try {
const r = await fetch(PALVELIN, {
method: 'POST', credentials: 'omit',
headers: { 'Content-Type': 'text/plain;charset=utf-8' },
body: JSON.stringify({ toiminto, parametrit }),
});
vastaus = await r.json();
} catch (e) {
throw new Error('Yhteys ei onnistunut. Yritä hetken päästä uudelleen.');
}
if (vastaus.virhe) throw new Error(vastaus.virhe);
return vastaus.tulos;
}
const $ = id => document.getElementById(id);
const TOISTUVUUS = { 'päivittäin': 'joka päivä', 'viikoittain': 'joka viikko', 'kerran': 'kerran' };
const JOKA_TOINEN = 'joka toinen päivä', VALITUT = 'päivät';
const VIIKONPAIVAT = ['ma', 'ti', 'ke', 'to', 'pe', 'la', 'su'];
let tiedot = null, kesken = 0;
const YHTEINEN = 'Yhteinen';
let haettu = 0; // milloin tiedot saatiin palvelimelta
let avoin = null; // auki oleva lomake: tehtävän id, 'maksu:' + lapsen nimi tai 'teki:' + tehtävän id
let laskelma = null; // auki oleva palkkalaskelma
let kuvalista = null; // auki oleva kuvasivu
const summa = sentit => (sentit / 100).toFixed(2).replace('.', ',');
const euroa = sentit => summa(sentit) + '\u00a0€'; // sitova väli: € ei jää yksin riville
// Käyttäjän kirjoittama teksti lisätään aina tekstinä, ei HTML:nä.
function el(tagi, ominaisuudet, ...sisalto) {
const e = Object.assign(document.createElement(tagi), ominaisuudet);
e.append(...sisalto);
return e;
}
const nappi = (teksti, luokka, onclick) =>
el('button', { type: onclick ? 'button' : 'submit', className: 'nappi ' + luokka, textContent: teksti, onclick: onclick || null });
function virhe(teksti) {
$('viesti').textContent = teksti;
$('viesti').hidden = !teksti;
}
// Palauttaa palvelimen vastauksen tai näyttää virheen ja palauttaa null.
function pyyda(toiminto, ...parametrit) {
kesken++;
return laheta_(toiminto, [avain, ...parametrit]).then(vastaus => {
kesken--;
virhe('');
return vastaus;
}, e => {
kesken--;
virhe(e.message);
return null;
});
}
async function kutsu(toiminto, ...parametrit) {
const uudet = await pyyda(toiminto, ...parametrit);
// Jos uusia painalluksia on vielä matkalla, odotetaan viimeistä vastausta.
if (uudet && !kesken) {
tiedot = { ...tiedot, ...uudet };
haettu = Date.now();
piirra();
}
return !!uudet;
}
// Kysyy vahvistuksen ponnahdusikkunassa. Esc ja ikkunan sulkeminen tarkoittavat peruutusta.
function vahvista(otsikko, teksti, hyvaksy, luokka) {
return new Promise(valmis => {
const ikkuna = el('dialog', {});
const kylla = nappi(hyvaksy, luokka, () => ikkuna.close('kylla'));
// Nappi herää hetken päästä, jottei vahingossa tehty kaksoisnapautus hyväksy muutosta.
kylla.disabled = true;
setTimeout(() => kylla.disabled = false, 400);
ikkuna.append(el('h2', { id: 'kysymys', textContent: otsikko }), el('p', { textContent: teksti }),
el('div', { className: 'alarivi' }, nappi('Peruuta', '', () => ikkuna.close()), kylla));
ikkuna.setAttribute('aria-labelledby', 'kysymys');
ikkuna.onclose = () => { ikkuna.remove(); valmis(ikkuna.returnValue === 'kylla'); };
document.body.append(ikkuna);
ikkuna.showModal();
});
}
async function vaihda(vanha, tekija) {
const tehdyksi = !vanha.tehty;
const kuka = tiedot.vanhempi ? tekija + ': ' : '';
if (!await vahvista(tehdyksi ? 'Merkitäänkö tehdyksi?' : 'Poistetaanko merkintä?',
kuka + vanha.nimi + ', ' + (tehdyksi ? '+' + euroa(vanha.hinta) : '−' + euroa(vanha.ansio)),
tehdyksi ? 'Kyllä, tehty' : 'Poista merkintä', tehdyksi ? 'vahva' : 'poista')) { piirra(); return; }
// Lista on voinut päivittyä ikkunan ollessa auki, joten tehtävä haetaan uudelleen.
const t = [...tiedot.lapset.flatMap(l => l.tehtavat), ...tiedot.yhteiset].find(x => x.id === vanha.id);
if (!t || t.tehty === tehdyksi) { piirra(); return; }
const lapsi = tiedot.lapset.find(l => l.nimi === tekija);
// Näytetään muutos heti ja haetaan oikea tila, jos tallennus epäonnistuu.
if (!t.tehty) t.ansio = t.hinta;
const muutos = t.tehty ? -t.ansio : t.ansio;
t.tehty = !t.tehty;
t.merkitsija = tiedot.nimi;
t.varaus = null;
t.tekija = tekija;
lapsi.saldo += muutos;
lapsi.viikolla += muutos;
piirra();
if (!await kutsu('merkitse', t.id, t.tehty, tekija)) {
const syy = $('viesti').textContent;
await kutsu('haeTiedot');
virhe(syy + ' Merkintä ei tallentunut.');
}
}
function avaa(mika) { avoin = mika; piirra(); }
// Lähettää lomakkeen ja estää kaksoispainallukset.
function laheta(lomake, toiminto) {
lomake.onsubmit = async ev => {
ev.preventDefault();
const n = lomake.querySelector('[type=submit]');
n.disabled = true;
await toiminto();
n.disabled = false;
};
return lomake;
}
function valikko(vaihtoehdot, valittu) {
const v = el('select', {}, ...vaihtoehdot.map(([value, textContent]) => el('option', { value, textContent })));
if (valittu) v.value = valittu;
return v;
}
// Sama lomake lisää uuden tehtävän ja muokkaa vanhaa.
function tehtavaLomake(t) {
const lapset = tiedot.lapset.map(l => [l.nimi, l.nimi]);
const nimi = el('input', { maxLength: 80, required: true, autocomplete: 'off', value: t ? t.nimi : '' });
lapset.push([YHTEINEN, 'Yhteinen, kuka ehtii ensin']);
const kenelle = valikko(t ? lapset : [['*', 'Jokaiselle lapselle oma'], ...lapset], t && t.lapsi);
const usein = valikko([['päivittäin', 'Joka päivä'], [JOKA_TOINEN, 'Joka toinen päivä'], [VALITUT, 'Mukautettu'],
['viikoittain', 'Joka viikko'], ['kerran', 'Kerran']], t && t.toistuvuus);
const alkaa = valikko([['', 'Tänään'], ['1', 'Huomenna']], t && t.toistuvuus === JOKA_TOINEN && !t.auki ? '1' : '');
const alkaaKentta = el('label', {}, 'Seuraava päivä', alkaa);
const ruudut = VIIKONPAIVAT.map(p => el('input', { type: 'checkbox', value: p, checked: !!t && t.paivat.includes(p) }));
const paivaKentta = el('fieldset', {}, el('legend', { textContent: 'Avoinna' }),
el('div', { className: 'paivat' }, ...ruudut.map(r => el('label', {}, r, el('span', { textContent: r.value })))));
const naytaKentat = () => {
alkaaKentta.hidden = usein.value !== JOKA_TOINEN;
paivaKentta.hidden = usein.value !== VALITUT;
};
usein.onchange = naytaKentat;
naytaKentat();
const aloitus = el('input', { type: 'time', value: t ? t.alkaa : '' });
const lopetus = el('input', { type: 'time', value: t ? t.loppuu : '' });
const hinta = el('input', { inputMode: 'decimal', required: true, autocomplete: 'off', value: t ? summa(t.hinta) : '', placeholder: '1,50' });
const kuvat = valikko([['', 'Ei kuvia'], ['vapaaehtoinen', 'Vapaaehtoiset'], ['pakollinen', 'Pakolliset']], t && t.kuvat);
const lomake = el('form', {},
el('label', {}, 'Tehtävä', nimi),
el('label', {}, 'Kenelle', kenelle),
el('div', { className: 'pari' }, el('label', {}, 'Toistuvuus', usein), el('label', {}, 'Hinta (€)', hinta)),
alkaaKentta, paivaKentta,
el('div', { className: 'pari puolet' }, el('label', {}, 'Alkaa klo', aloitus), el('label', {}, 'Päättyy klo', lopetus)),
el('span', { className: 'pieni', textContent: 'Jätä ajat tyhjiksi, jos tehtävän voi tehdä milloin vain.' }),
el('label', {}, 'Ennen- ja jälkeen-kuvat', kuvat));
if (t) {
lomake.append(el('div', { className: 'alarivi' },
nappi('Tallenna', ''),
nappi('Peruuta', '', () => avaa(null)),
nappi('Poista tehtävä', 'poista', async () => {
if (await kutsu('poistaTehtava', t.id)) avaa(null);
})));
} else lomake.append(nappi('Lisää tehtävä', 'vahva'));
return laheta(lomake, async () => {
const ok = await kutsu('tallennaTehtava', {
id: t ? t.id : '', nimi: nimi.value, lapsi: kenelle.value, toistuvuus: usein.value, hinta: hinta.value,
alkaaHuomenna: !!alkaa.value, paivat: ruudut.filter(r => r.checked).map(r => r.value),
alkaa: aloitus.value, loppuu: lopetus.value, kuvat: kuvat.value,
});
if (ok && t) avaa(null);
else if (ok) nimi.value = hinta.value = aloitus.value = lopetus.value = '';
});
}
function maksuLomake(lapsi) {
const maara = el('input', { inputMode: 'decimal', required: true, autocomplete: 'off', value: summa(lapsi.saldo) });
return laheta(el('form', {},
el('label', {}, 'Maksettu summa (€)', maara),
el('div', { className: 'alarivi' }, nappi('Kirjaa maksu', ''), nappi('Peruuta', '', () => avaa(null)))),
async () => { if (await kutsu('kirjaaMaksu', lapsi.nimi, maara.value)) avaa(null); });
}
function asetusLomake() {
const kentta = arvo => el('input', { inputMode: 'decimal', autocomplete: 'off', value: arvo });
const pohjat = tiedot.pohjapalkat.map(p => ({ nimi: p.nimi, kentta: kentta(summa(p.summa)) }));
pohjat.forEach(p => p.kentta.required = true);
const voimaan = valikko([['', 'Ensi viikosta alkaen'], ['heti', 'Jo tältä viikolta alkaen']]);
const viikko = el('span', { className: 'pieni' });
const naytaViikko = () => viikko.textContent = 'Tämän viikon pohjapalkat nyt: ' +
tiedot.pohjapalkat.map(p => p.nimi + ' ' + euroa(p.viikolla)).join(', ') + '.';
naytaViikko();
const budjetti = kentta(tiedot.budjetti === null ? '' : summa(tiedot.budjetti));
const tila = el('span', { className: 'pieni', role: 'status' });
return laheta(el('form', {},
...pohjat.map(p => el('label', {}, 'Pohjapalkka, ' + p.nimi + ' (€ / viikko)', p.kentta)),
el('label', {}, 'Pohjapalkat voimaan', voimaan), viikko,
el('label', {}, 'Koko viikon budjetti (€)', budjetti),
el('span', { className: 'pieni', textContent: 'Kaikkien lasten pohjapalkat ja provisiot yhteensä. Jätä tyhjäksi, jos budjettia ei ole.' }),
nappi('Tallenna', ''), tila), async () => {
tila.textContent = '';
const ok = await kutsu('tallennaAsetukset', {
pohjapalkat: pohjat.map(p => ({ nimi: p.nimi, summa: p.kentta.value })), budjetti: budjetti.value,
heti: !!voimaan.value,
});
if (!ok) return;
voimaan.value = '';
naytaViikko();
const pohjaYht = tiedot.pohjapalkat.reduce((yht, p) => yht + p.summa, 0);
tila.textContent = 'Tallennettu.' + (tiedot.budjetti !== null && pohjaYht > tiedot.budjetti
? ' Huomaa: pelkät pohjapalkat (' + euroa(pohjaYht) + ') ylittävät budjetin.' : '');
});
}
// Budjetti vain varoittaa. Lapset saavat palkkionsa, vaikka se ylittyisi.
function budjettiKortti() {
const kaytetty = tiedot.lapset.reduce((yht, l) => yht + l.viikolla, 0);
const jaljella = tiedot.budjetti - kaytetty;
const osuus = el('div', {});
osuus.style.width = Math.min(100, tiedot.budjetti ? kaytetty / tiedot.budjetti * 100 : 100) + '%';
const k = el('section', { className: 'lapsi' + (jaljella < 0 ? ' yli' : '') },
el('div', { className: 'ylarivi' },
el('div', {},
el('h2', { textContent: 'Viikon budjetti' }),
el('span', { className: 'pieni', textContent: 'käytetty ' + euroa(kaytetty) + ' / ' + euroa(tiedot.budjetti) })),
el('div', { className: 'saldo' },
el('b', { textContent: euroa(Math.abs(jaljella)) }),
el('span', { className: 'pieni', textContent: jaljella < 0 ? 'yli budjetin' : 'jäljellä' }))),
el('div', { className: 'palkki' }, osuus));
k.style.setProperty('--vari', 'var(--v0)');
return k;
}
const pvm = p => p.split('-').reverse().map(Number).join('.');
async function avaaLaskelma(lapsi, viikkojaSitten) {
const uusi = await pyyda('haePalkkalaskelma', lapsi, viikkojaSitten);
if (uusi) { laskelma = uusi; piirra(); window.scrollTo(0, 0); }
}
const tieto = (nimi, arvo) => [el('dt', { textContent: nimi }), el('dd', { textContent: arvo })];
const ylarivi = (otsikko, alaotsikko, luku, selite) => el('div', { className: 'ylarivi' },
el('div', {}, el('h2', { textContent: otsikko }), el('span', { className: 'pieni', textContent: alaotsikko })),
el('div', { className: 'saldo' }, el('b', { textContent: luku }), el('span', { className: 'pieni', textContent: selite })));
// Kaikki ansaitut palkat alusta asti ja se, mihin ne ovat menneet.
function tuloKortti(p) {
const t = p.kokonaistulot;
const k = el('section', { className: 'lapsi lisa' },
ylarivi('Kokonaistulot', pvm(t.alkaen) + ' alkaen', euroa(t.ansaittu), 'ansaittu'),
el('dl', { className: 'summat' },
...tieto('Maksettu rahana', euroa(t.maksettu)),
...tieto('Sijoitettu', euroa(t.sijoitettu)),
...tieto('Maksamatta', euroa(t.ansaittu - t.maksettu - t.sijoitettu))));
k.style.setProperty('--vari', 'var(--v0)');
return k;
}
// Sijoitukseen liittyvä kutsu palauttaa uuden laskelman. Päänäkymä haetaan, kun sinne palataan.
async function muutaSijoitusta(toiminto, ...parametrit) {
const uusi = await pyyda(toiminto, ...parametrit);
if (uusi) { laskelma = uusi; avoin = null; piirra(); }
}
function sijoitusLomake(maksamatta) {
const maara = el('input', { inputMode: 'decimal', required: true, autocomplete: 'off', placeholder: '1,00' });
const tulos = el('p', { className: 'tulos', role: 'status' });
const vahvista = nappi('Sijoita', 'vahva');
const laske = () => {
const teksti = maara.value.trim().replace(',', '.');
const oma = /^\d{1,3}(\.\d{1,2})?$/.test(teksti) ? Math.round(teksti * 100) : 0;
const liikaa = oma > maksamatta;
vahvista.disabled = !oma || liikaa;
tulos.textContent = liikaa ? 'Voit sijoittaa enintään ' + euroa(maksamatta) + '.'
: oma ? 'Sinä ' + euroa(oma) + ' + Iskä ' + euroa(oma) + ' = ' + euroa(2 * oma) + ' sijoituksiin. Rahana maksettavaa jää ' + euroa(maksamatta - oma) + '.'
: 'Voit sijoittaa enintään ' + euroa(maksamatta) + '. Iskä tuplaa summan.';
};
maara.oninput = laske;
laske();
return laheta(el('form', {},
el('label', {}, 'Kuinka paljon sijoitat? (€)', maara), tulos, vahvista,
nappi('Peruuta', '', () => avaa(null))),
() => muutaSijoitusta('sijoita', maara.value));
}
function arvoLomake(p) {
const arvo = el('input', { inputMode: 'decimal', required: true, autocomplete: 'off' });
return laheta(el('form', {},
el('label', {}, 'Salkun arvo Nordnetissä nyt (€)', arvo),
el('span', { className: 'pieni', textContent: 'Merkitse siirretyt rahat ensin siirretyiksi, jotta tuotto lasketaan oikein.' }),
nappi('Tallenna arvo', '')),
() => muutaSijoitusta('tallennaSalkunArvo', p.lapsi, arvo.value));
}
// Palkki ja luvut erottavat oman rahan, isän tuplauksen ja salkun oikean tuoton.
function sijoitusKortti(p) {
const s = p.sijoitukset, maksamatta = p.kokonaistulot.ansaittu - p.kokonaistulot.maksettu - p.kokonaistulot.sijoitettu;
const lapsi = !tiedot.vanhempi;
const k = el('section', { className: 'lapsi lisa' },
ylarivi('Sijoitukset', s.arvoPaiva ? 'arvo päivitetty ' + pvm(s.arvoPaiva) : s.oma ? 'Iskä sijoittaa rahat Nordnetiin' : 'Iskä tuplaa sijoitetun summan',
euroa(s.arvo), 'arvo nyt'));
k.style.setProperty('--vari', 'var(--v2)');
if (s.oma) {
const osat = [['oma', s.oma], ['isan', s.isan], ['tuotto', Math.max(0, s.tuotto || 0)]].filter(o => o[1]);
k.append(
el('div', { className: 'palkki osat' }, ...osat.map(([luokka, maara]) => {
const osa = el('div', { className: luokka });
osa.style.flexGrow = maara;
return osa;
})),
el('dl', { className: 'summat' },
...tieto(lapsi ? 'Itse sijoitit' : 'Lapsi sijoitti', euroa(s.oma)),
...tieto('Iskä tuplasi', '+' + euroa(s.isan)),
...(s.tuotto === null ? [] : tieto('Tuotto Nordnetissä', (s.tuotto < 0 ? '−' : '+') + euroa(Math.abs(s.tuotto))))),
el('p', { className: 'tulos', textContent: 'Jokainen ' + (lapsi ? 'sijoittamasi' : 'lapsen sijoittama') + ' euro on nyt ' + euroa(Math.round(100 * s.arvo / s.oma)) + '.' }));
k.querySelectorAll('dt').forEach((dt, i) => dt.className = ['oma', 'isan', 'tuotto'][i]);
// 5 % on esimerkki, ei lupaus. Tarkoitus on näyttää, mitä aika tekee.
if (s.arvo > 0) k.append(el('p', { className: 'pieni', textContent:
'Esimerkki: jos arvo kasvaisi 5 % vuodessa, siitä tulisi 10 vuodessa ' + euroa(Math.round(s.arvo * 1.05 ** 10)) + '. Arvo voi myös laskea.' }));
} else if (lapsi) {
k.append(el('p', { className: 'tulos', textContent: 'Kun sijoitat 1,00 €, Iskä lisää toisen euron. Sijoituksissasi on heti 2,00 €.' }));
} else k.append(el('p', { className: 'tyhja', textContent: 'Ei vielä sijoituksia.' }));
if (s.odottaa.length) {
k.append(el('ul', {}, ...s.odottaa.map(o => {
const peru = nappi('Peru', '', () => { peru.disabled = true; muutaSijoitusta('peruSijoitus', o.id).then(() => peru.disabled = false); });
peru.setAttribute('aria-label', 'Peru sijoitus ' + euroa(o.oma));
return el('li', {}, el('div', { className: 'tyo' },
el('span', { textContent: euroa(o.oma) + ' + ' + euroa(o.isan) }),
el('span', { className: 'pieni', textContent: 'odottaa siirtoa Nordnetiin' })), peru);
})));
}
if (lapsi && avoin === 'sijoita') k.append(sijoitusLomake(maksamatta));
else if (lapsi) {
const n = nappi('Sijoita', 'vahva', () => avaa('sijoita'));
n.disabled = maksamatta <= 0;
k.append(el('div', { className: 'alarivi' }, n),
...(n.disabled ? [el('p', { className: 'pieni', textContent: 'Voit sijoittaa, kun sinulla on maksamatonta palkkaa.' })] : []));
} else if (s.siirretty) k.append(arvoLomake(p));
return k;
}
// Isän lista: mitä Nordnetiin pitää siirtää. Merkintä koskee vain listalla näkyviä sijoituksia.
function siirtoKortti() {
const rivit = tiedot.lapset.filter(l => l.siirtamatta && l.siirtamatta.length).map(l => {
const oma = l.siirtamatta.reduce((yht, s) => yht + s.oma, 0);
const isan = l.siirtamatta.reduce((yht, s) => yht + s.isan, 0);
const n = nappi('Siirretty', '', () => { n.disabled = true; tee('merkitseSiirretyksi', l.siirtamatta.map(s => s.id)); });
n.setAttribute('aria-label', 'Siirretty Nordnetiin: ' + l.nimi);
return el('li', {}, el('div', { className: 'tyo' },
el('span', { textContent: l.nimi + ' ' + euroa(oma + isan) }),
el('span', { className: 'pieni', textContent: 'lapsen ' + euroa(oma) + ' + Iskän ' + euroa(isan) })), n);
});
if (!rivit.length) return [];
return [el('section', { className: 'lapsi' },
el('h2', { textContent: 'Siirrä Nordnetiin' }),
el('span', { className: 'pieni', textContent: 'Paina Siirretty, kun olet siirtänyt rahat lapsen salkkuun.' }),
el('ul', {}, ...rivit))];
}
function laskelmaKortti(p) {
const provisio = p.provisiot.reduce((yht, r) => yht + r.hinta * r.kerrat, 0);
const palkka = p.pohja + provisio;
const rivi = (luokka, ...solut) => el('tr', { className: luokka }, ...solut.map(s => el('td', { textContent: s })));
const taulukko = el('table', {},
el('thead', {}, el('tr', {}, ...['Palkkalaji', 'Kerrat', 'à €', 'Yhteensä €'].map(t => el('th', { textContent: t })))),
el('tbody', {},
rivi('', 'Pohjapalkka', '1', summa(p.pohja), summa(p.pohja)),
...p.provisiot.map(r => rivi('', 'Provisio: ' + r.selite, r.kerrat, summa(r.hinta), summa(r.hinta * r.kerrat))),
rivi('summa', 'Viikon palkka', '', '', summa(palkka)),
...(p.edellinen ? [rivi('', 'Aiemmilta viikoilta maksamatta', '', '', summa(p.edellinen))] : []),
...(p.maksettu ? [rivi('', 'Maksettu viikon aikana', '', '', summa(-p.maksettu))] : []),
...(p.sijoitettu ? [rivi('', 'Sijoitettu viikon aikana', '', '', summa(-p.sijoitettu))] : []),
rivi('summa loppu', 'Maksettavaa', '', '', summa(p.edellinen + palkka - p.maksettu - p.sijoitettu))));
const siirry = (teksti, n, pois) => {
const n1 = nappi(teksti, '', () => avaaLaskelma(p.lapsi, n));
n1.disabled = pois;
return n1;
};
return el('section', { className: 'lapsi' },
el('h2', { textContent: 'Palkkalaskelma' }),
el('dl', {},
...tieto('Työntekijä', p.lapsi),
...tieto('Työnantaja', p.tyonantaja),
...tieto('Palkkakausi', 'viikko ' + p.viikko + ', ' + pvm(p.alku) + '–' + pvm(p.loppu)),
...tieto('Laadittu', pvm(p.laadittu) + (p.viikkojaSitten ? '' : ' (viikko on kesken)'))),
taulukko,
el('div', { className: 'alarivi' },
nappi('Tulosta', '', () => window.print()),
siirry('Edellinen viikko', p.viikkojaSitten + 1, !p.aiempia),
siirry('Seuraava viikko', p.viikkojaSitten - 1, !p.viikkojaSitten)));
}
// Yhteisessä tehtävässä vanhempi valitsee, kenelle palkkio kuuluu.
function tekijaValinta(t) {
return el('li', { className: 'muokkaus' },
el('p', { className: 'tyhja', textContent: t.nimi + ': kuka teki?' }),
el('div', { className: 'alarivi' },
...tiedot.lapset.map(l => nappi(l.nimi, '', () => { avoin = null; vaihda(t, l.nimi); })),
...(varattu(t) ? [nappi('Vapauta varaus', '', async () => { if (await kutsu('varaa', t.id, false)) avaa(null); })] : []),
nappi('Peruuta', '', () => avaa(null))));
}
// Minuutteja vuorokauden alusta palvelimen kellon mukaan, jotta puhelimen väärä aika ei haittaa.
function minuutit() {
const [h, m] = tiedot.kello.split(':').map(Number);
return h * 60 + m + Math.floor((Date.now() - haettu) / 60000);
}
const minuuteiksi = kello => kello.slice(0, 2) * 60 + Number(kello.slice(3));
function aikatila(t) {
if (t.alkaa && minuutit() < minuuteiksi(t.alkaa)) return 'ennen';
if (t.loppuu && minuutit() >= minuuteiksi(t.loppuu)) return 'ohi';
return 'nyt';
}
// Varaus, jos se on vielä voimassa. Aika lasketaan siitä, kun tiedot haettiin.
const varattu = t => !t.tehty && t.varaus && (Date.now() - haettu) / 60000 < t.varaus.minuutteja ? t.varaus : null;
// Epäonnistumisen jälkeen haetaan oikea tila: joku muu on voinut ehtiä väliin.
async function tee(toiminto, ...parametrit) {
if (await kutsu(toiminto, ...parametrit)) return;
const syy = $('viesti').textContent;
await kutsu('haeTiedot');
virhe(syy);
}
// Pienentää kuvan niin, että se mahtuu taulukkoon. Palauttaa base64-tekstin.
async function pienenna(tiedosto) {
const osoite = await new Promise((ok, ei) => {
const lukija = new FileReader();
lukija.onload = () => ok(lukija.result);
lukija.onerror = ei;
lukija.readAsDataURL(tiedosto);
});
const kuva = new Image();
await new Promise((ok, ei) => { kuva.onload = ok; kuva.onerror = ei; kuva.src = osoite; });
for (const sivu of [800, 640, 480]) {
const suhde = Math.min(1, sivu / Math.max(kuva.naturalWidth, kuva.naturalHeight));
const piirros = el('canvas', {
width: Math.round(kuva.naturalWidth * suhde), height: Math.round(kuva.naturalHeight * suhde) });
piirros.getContext('2d').drawImage(kuva, 0, 0, piirros.width, piirros.height);
for (const laatu of [0.75, 0.6, 0.45, 0.3]) {
const data = piirros.toDataURL('image/jpeg', laatu).split(',')[1];
if (data.length <= 90000) return data;
}
}
throw new Error('liian iso');
}
function kuvaNappi(t, vaihe, otettu, estetty) {
const n = nappi((vaihe === 'ennen' ? 'Ennen' : 'Jälkeen') + (otettu ? ' ✓' : '-kuva'), '', () => {
// Kenttä on listan ulkopuolella, jottei se katoa, jos lista päivittyy kameran ollessa auki.
const kamera = $('kamera');
kamera.value = '';
kamera.onchange = async () => {
if (!kamera.files[0]) return;
const nyt = $(n.id) || n;
nyt.disabled = true;
nyt.textContent = 'Lähetetään…';
let data;
try { data = await pienenna(kamera.files[0]); } catch (e) {
piirra();
virhe('Kuvaa ei voitu lukea. Yritä uudelleen.');
return;
}
await tee('tallennaKuva', t.id, vaihe, data);
};
kamera.click();
});
n.id = vaihe + t.id;
n.disabled = estetty;
return n;
}
// Lapsen napit rivin alla: kuvat ja varauksen vapautus.
function tyoNapit(t) {
const oma = t.lapsi !== YHTEINEN, varaus = varattu(t);
if (tiedot.vanhempi || t.tehty || !t.auki || aikatila(t) !== 'nyt') return null;
if (!oma && !(varaus && varaus.lapsi === tiedot.nimi)) return null;
const napit = [];
if (t.kuvat) napit.push(kuvaNappi(t, 'ennen', t.ennen, t.jalkeen), kuvaNappi(t, 'jälkeen', t.jalkeen, !t.ennen));
if (!oma) napit.push(nappi('Vapauta', '', () => tee('varaa', t.id, false)));
return napit.length ? el('div', { className: 'tyot' }, ...napit) : null;
}
async function avaaKuvat(lapsi) {
const uusi = await pyyda('haeKuvalista', lapsi);
if (uusi) { kuvalista = uusi; piirra(); window.scrollTo(0, 0); }
}
function kuvaKortti(lista) {
const rivi = (tyo, heti) => {
const li = el('li', {}, el('div', { className: 'tyo' },
el('span', { textContent: tyo.nimi }),
el('span', { className: 'pieni', textContent: pvm(tyo.paiva) +
[['ennen', tyo.ennen], ['jälkeen', tyo.jalkeen]].map(([v, klo]) => ', ' + v + (klo ? ' ' + klo.replace(':', '.') : ' puuttuu')).join('') })));
const nayta = nappi('Näytä', '', async () => {
nayta.disabled = true;
const kuvat = await pyyda('haeKuvat', lista.lapsi, tyo.tehtavaId, tyo.jakso);
nayta.disabled = false;
if (!kuvat) return;
nayta.remove();
const kuva = (nimi, data) => el('figure', {}, el('figcaption', { className: 'pieni', textContent: nimi }),
data ? el('img', { src: 'data:image/jpeg;base64,' + data, alt: tyo.nimi + ', ' + nimi.toLowerCase() }) : 'Ei kuvaa');
li.append(el('div', { className: 'kuvapari' }, kuva('Ennen', kuvat.ennen), kuva('Jälkeen', kuvat.jalkeen)));
if (tiedot.vanhempi) li.append(el('div', { className: 'kuvapari' }, nappi('Poista kuvat', 'poista', async () => {
const uusi = await pyyda('poistaKuvat', lista.lapsi, tyo.tehtavaId, tyo.jakso);
if (uusi) { kuvalista = uusi; piirra(); }
})));
});
li.append(nayta);
if (heti) nayta.click();
return li;
};
return el('section', { className: 'lapsi' },
el('h2', { textContent: 'Kuvat, ' + lista.lapsi }),
el('span', { className: 'pieni', textContent: 'Kuvat poistuvat 14 päivän kuluttua.' }),
lista.tyot.length ? el('ul', {}, ...lista.tyot.map((t, i) => rivi(t, !i))) : el('p', { className: 'tyhja', textContent: 'Ei kuvia.' }),
el('div', { className: 'alarivi' }, nappi('Takaisin', '', () => { kuvalista = null; piirra(); kutsu('haeTiedot'); })));
}
function aikaraja(t) {
const [a, l] = [t.alkaa, t.loppuu].map(k => k.replace(/^0/, '').replace(':', '.'));
if (a && l) return ', klo ' + a + '–' + l;
return a ? ', klo ' + a + ' alkaen' : l ? ', klo ' + l + ' mennessä' : '';
}
function selite(t) {
if (!t.tehty) {
const milloin = t.toistuvuus === VALITUT ? t.paivat.join(', ') : TOISTUVUUS[t.toistuvuus] || t.toistuvuus;
const tila = !t.auki ? ' (ei tänään)' : { ennen: ' (ei vielä)', ohi: ' (aika päättyi)', nyt: '' }[aikatila(t)];
const v = varattu(t);
if (v) return (v.lapsi === tiedot.nimi ? 'sinulla työn alla' : v.lapsi + ': työn alla') + ', varattu klo ' + v.asti.replace(/^0/, '').replace(':', '.') + ' asti';
return milloin + aikaraja(t) + (t.kuvat === 'pakollinen' ? ', vaatii kuvat' : '') + tila;
}
const kuvat = t.ennen || t.jalkeen ? ', kuvat tallessa' : '';
if (t.lapsi !== YHTEINEN) return 'merkitsi ' + t.merkitsija + kuvat;
return 'teki ' + t.tekija + (t.merkitsija === t.tekija ? '' : ', merkitsi ' + t.merkitsija) + kuvat;
}
function painettu(t) {
if (!tiedot.vanhempi && !t.tehty && t.kuvat === 'pakollinen' && !(t.ennen && t.jalkeen)) {
const varaa = t.lapsi === YHTEINEN && !varattu(t);
virhe(varaa ? 'Tämä tehtävä vaatii kuvat. Paina ensin Varaa.' : 'Ota ensin ennen- ja jälkeen-kuva.');
return;
}
if (t.lapsi !== YHTEINEN) vaihda(t, t.lapsi);
else if (t.tehty) vaihda(t, t.tekija);
else if (tiedot.vanhempi) avaa('teki:' + t.id);
else vaihda(t, tiedot.nimi);
}
function tehtavaRivi(t) {
if (avoin === t.id) return el('li', { className: 'muokkaus' }, tehtavaLomake(t));
if (avoin === 'teki:' + t.id) return tekijaValinta(t);
const varaus = varattu(t);
const toisella = !tiedot.vanhempi && !!varaus && varaus.lapsi !== tiedot.nimi;
const ruutu = el('span', { className: 'ruutu' });
ruutu.innerHTML = '<svg viewBox="0 0 20 20" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10.5l4 4 8-9"/></svg>';
const rivi = el('button', { className: 'tehtava', type: 'button', id: t.id, onclick: () => painettu(t),
disabled: (!t.tehty && (!t.auki || (!tiedot.vanhempi && aikatila(t) !== 'nyt'))) || (!tiedot.vanhempi && t.tehty && t.lapsi === YHTEINEN && t.tekija !== tiedot.nimi) || toisella },
ruutu,
el('span', { className: 'kuvaus' },
el('span', { className: 'nimi', textContent: t.nimi }),
el('span', { className: 'pieni', textContent: selite(t) })),
el('span', { className: 'hinta', textContent: euroa(t.tehty ? t.ansio : t.hinta) }));
rivi.setAttribute('role', 'checkbox');
rivi.setAttribute('aria-checked', t.tehty);
const li = el('li', {}, rivi);
if (tiedot.vanhempi) {
const m = nappi('✎', 'pikku', () => avaa(t.id));
m.setAttribute('aria-label', 'Muokkaa: ' + t.nimi);
li.append(m);
} else if (t.lapsi === YHTEINEN && !varaus && !rivi.disabled && !t.tehty) {
const n = nappi('Varaa', 'varaa', () => { n.disabled = true; tee('varaa', t.id, true); });
n.setAttribute('aria-label', 'Ota työn alle: ' + t.nimi);
li.append(n);
}
const napit = tyoNapit(t);
if (napit) li.append(napit);
return li;
}
// Järjestys: itselle varatut, nyt tehtävissä, myöhemmin tänään, tehdyt, aika päättyi, ei tänään.
const omaVaraus = t => varattu(t) && varattu(t).lapsi === tiedot.nimi;
const sija = t => omaVaraus(t) ? -1 : t.tehty ? 2 : !t.auki ? 4 : { nyt: 0, ennen: 1, ohi: 3 }[aikatila(t)];
const jarjesta = lista => [...lista].sort((a, b) => sija(a) - sija(b));
function yhteisetKortti() {
const k = el('section', { className: 'lapsi' },
el('h2', { textContent: 'Yhteiset tehtävät' }),
el('span', { className: 'pieni', textContent: tiedot.vanhempi ? 'Palkkion saa se, joka ehtii ensin.' :
'Palkkion saa se, joka ehtii ensin. Varaa-napilla otat tehtävän työn alle kahdeksi tunniksi.' }),
el('ul', {}, ...jarjesta(tiedot.yhteiset).map(tehtavaRivi)));
k.style.setProperty('--vari', 'var(--teksti)');
return k;
}
function kortti(lapsi, i) {
const lista = jarjesta(lapsi.tehtavat);
const tehty = lista.filter(t => t.tehty).length;
const tanaan = lista.filter(t => t.tehty || t.auki).length;
const k = el('section', { className: 'lapsi' },
el('div', { className: 'ylarivi' },
el('div', {},
el('h2', { textContent: tiedot.vanhempi ? lapsi.nimi : 'Tehtäväsi' }),
el('span', { className: 'pieni', textContent:
(tanaan ? tehty + '/' + tanaan + ' tehty, ' : '') + 'tällä viikolla ' + euroa(lapsi.viikolla) })),
el('div', { className: 'saldo' },
el('b', { textContent: euroa(lapsi.saldo) }),
el('span', { className: 'pieni', textContent: 'maksamatta' }))));
k.style.setProperty('--vari', 'var(--v' + (i % 3) + ')');
k.append(lista.length
? el('ul', {}, ...lista.map(tehtavaRivi))
: el('p', { className: 'tyhja', textContent: tiedot.vanhempi ? 'Ei tehtäviä. Lisää ensimmäinen alta.' : 'Ei tehtäviä juuri nyt.' }));
if (avoin === 'maksu:' + lapsi.nimi) k.append(maksuLomake(lapsi));
else {
const napit = el('div', { className: 'alarivi' }, nappi('Palkkalaskelma', '', () => avaaLaskelma(lapsi.nimi, 0)));
if (lapsi.kuvia) napit.append(nappi('Kuvat', '', () => avaaKuvat(lapsi.nimi)));
if (tiedot.vanhempi && lapsi.saldo > 0) napit.append(nappi('Merkitse maksetuksi', '', () => avaa('maksu:' + lapsi.nimi)));
k.append(napit);
}
return k;
}
// Hakee uusimmat tiedot siihen näkymään, joka on auki.
async function paivita() {
const n = $('paivita');
n.disabled = true;
n.textContent = 'Haetaan…';
let ok = await kutsu('avaaSovellus');
if (ok && laskelma) {
const uusi = await pyyda('haePalkkalaskelma', laskelma.lapsi, laskelma.viikkojaSitten);
if (uusi && laskelma) laskelma = uusi;
ok = !!uusi;
} else if (ok && kuvalista) {
const uusi = await pyyda('haeKuvalista', kuvalista.lapsi);
if (uusi && kuvalista) kuvalista = uusi;
ok = !!uusi;
}
if (ok) {
// Toinen vanhempi on voinut muuttaa palkkoja, joten lomake tehdään uudelleen.
const vanha = $('asetukset').querySelector('form');
if (vanha) vanha.remove();
piirra();
}
n.textContent = ok ? 'Päivitetty ✓' : 'Päivitä';
n.disabled = false;
if (ok) setTimeout(() => { if (!n.disabled) n.textContent = 'Päivitä'; }, 2000);
}
// Nappi lisätään tässä, jotta se tulee molempiin osoitteisiin.
const ylapalkki = el('header', { id: 'ylapalkki' });
$('otsikko').replaceWith(ylapalkki);
const otsikko = el('h1', { id: 'otsikko', textContent: 'Perheen palkanlaskenta' });
ylapalkki.append(otsikko, el('button', { id: 'paivita', type: 'button', className: 'nappi', textContent: 'Päivitä', onclick: paivita }));
function piirra() {
if (!tiedot) return;
piirretty = tilat();
const fokus = document.activeElement && document.activeElement.id;
$('otsikko').textContent = tiedot.vanhempi ? 'Perheen palkanlaskenta' : 'Hei ' + tiedot.nimi + '!';
$('lisays').hidden = $('asetukset').hidden = !tiedot.vanhempi || !!laskelma || !!kuvalista;
if (kuvalista) { $('lista').replaceChildren(kuvaKortti(kuvalista)); return; }
if (laskelma) {
const takaisin = nappi('Takaisin', 'takaisin', () => { laskelma = null; avoin = null; piirra(); window.scrollTo(0, 0); kutsu('haeTiedot'); });
$('lista').replaceChildren(takaisin, tuloKortti(laskelma), sijoitusKortti(laskelma), laskelmaKortti(laskelma));
return;
}
$('lista').replaceChildren(...(tiedot.vanhempi ? siirtoKortti() : []),
...(tiedot.vanhempi && tiedot.budjetti !== null ? [budjettiKortti()] : []),
...tiedot.lapset.map(kortti), ...(tiedot.yhteiset.length ? [yhteisetKortti()] : []));
if (fokus && $(fokus)) $(fokus).focus({ preventScroll: true });
if (!tiedot.vanhempi) return;
if (!$('lisays').querySelector('form')) $('lisays').append(tehtavaLomake(null));
if (!$('asetukset').querySelector('form')) $('asetukset').append(asetusLomake());
}
// Kun sivulle palataan, näytetään muiden tekemät merkinnät ja uusi päivä.
document.addEventListener('visibilitychange', () => {
if (!document.hidden && tiedot && !kesken && !avoin && !laskelma && !kuvalista) kutsu('avaaSovellus');
});
// Jos sivu on auki, kun tehtävän aika alkaa tai päättyy, lista päivittyy itse.
const tilat = () => [...tiedot.lapset.flatMap(l => l.tehtavat), ...tiedot.yhteiset].map(t => aikatila(t) + !!varattu(t)).join();
let piirretty = '';
setInterval(() => {
if (document.hidden || !tiedot || kesken || avoin || laskelma || kuvalista) return;
if (minuutit() >= 1440) kutsu('avaaSovellus');
else if (tilat() !== piirretty) piirra();
}, 15000);
kutsu('avaaSovellus').then(ok => { if (!ok) $('lista').replaceChildren(); });
