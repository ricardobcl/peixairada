// A stand-in for MediaWiki's API (2026-12-16), the two asks the goat makes (server/goat.mjs): `action=parse` of the
// article's `prop=sections`, and of one section's `prop=wikitext` — its Career statistics written as the real one is,
// two tables, the clubs' and the national teams', with references, notes, links and cell attributes in them — on a
// loopback port, for the tests and the scenarios. `set(club, country)` changes the goals; `fail(status)` answers every
// ask with that status (null again for the article); `calls` holds each ask's `prop`.
//   import { startFakeWiki } from './fakewiki.mjs';
//   const wiki = await startFakeWiki({ club: 843, country: 146 });
//   … env GOAT_API = wiki.url … wiki.set(844, 146) … await wiki.close();
import { createServer } from 'node:http';

const SECTIONS = ['Early life', 'Club career', 'International career', 'Career statistics', 'Club', 'International'];

/** The section's wikitext for these goals: a club's seasons, its Total, the Career total; the youth teams, then the
 *  senior team's years and its Total, then every team's Career total — the last figure of each row its goals. */
export function statsWikitext(club, country) {
  const first = club - 118 - 40;
  const year = country - 140;

  return `==Career statistics==
===Club===
{{updated|match played 12 December 2026}}<ref>{{cite web |url=https://example.com/club-matches/ |title=Club matches |access-date=12 December 2026}}</ref>
{| class="wikitable nowrap" style="text-align:center"
|+ Appearances and goals by club, season and competition
!rowspan=2|Club
!rowspan=2|Season
!colspan=3|League
!colspan=2|National cup{{efn|Includes [[Taça de Portugal]], [[King's Cup (Saudi Arabia)|King's Cup]]}}
!colspan=2|Total
|-
!Division||Apps||Goals||Apps||Goals||Apps||Goals
|-
|[[Sporting CP]]<ref>{{cite web |url=https://example.com/sporting |title=Sporting {{!}} 2002–03}}</ref>
|[[2002–03 Sporting CP season|2002–03]]
|[[Primeira Liga]]
|25||3||3||2||28||${first}
|-
|rowspan=2|[[Manchester United F.C.|Manchester United]]
|[[2003–04 Manchester United F.C. season|2003–04]]
|[[Premier League]]
|29||4||5||2{{efn|name=UCL|Appearances in [[UEFA Champions League]]}}||34||6
|-
|[[2008–09 Manchester United F.C. season|2008–09]]
|Premier League
|33||18||2||1||colspan="2"|—
|-
!colspan="2"|Total
!196!!84!!26!!13!!292!!118
|-
|[[Al-Nassr FC|Al-Nassr]]
|[[2026–27 Al-Nassr FC season|2026–27]]
|Saudi Pro League
|14||11||0||0||18||40
|-
!colspan="3"|Career total
!774!!611!!78!!44!!${(club + 1000).toLocaleString('en-US')}!!${club.toLocaleString('en-US')}
|}
<templatestyles src="Reflist/styles.css" /><div class="reflist reflist-lower-alpha"><references group="lower-alpha" /></div>

===International===
{{for|a comprehensive listing of international goals|List of international goals}}

{|class="wikitable" style="text-align:center"
|+ Appearances and goals by national team, year and competition<ref name="FPF">{{cite web|url=https://example.com/fpf|title=Player|publisher=[[Portuguese Football Federation]]}}</ref>
|-
!rowspan=2|Team
!rowspan=2|Year
!colspan=2|Competitive
!colspan=2|Friendly
!colspan=2|Total
|-
!Apps!!Goals!!Apps!!Goals!!Apps!!Goals
|-
|[[Portugal national under-15 football team|Portugal U15]]
|2001
|2<ref group="lower-alpha">Appearances in the [[2001 European Youth Summer Olympic Festival]].</ref>
|1
|7
|6
|9
|7
|-
|rowspan=2|[[Portugal national under-21 football team|Portugal U21]]
|2002
|0
|0
|1
|1
|1
|1
|-
!Total
!7
!2
!3
!1
!10
!3
|-
| rowspan="2" |[[Portugal national football team|Portugal]]
|2003
|0
|0
|2
|0
|2
|${year}
|-
|2026
|3<ref group="lower-alpha">Five appearances and three goals in the [[2026 FIFA World Cup]].</ref>
|2
|0
|8
|3
|140
|-
!Total
!178
!124
!56
!22
!234
!${country}
|-
!colspan=2|Career total
!193
!131
!75
!33
!268
!${country + 18}
|}
'''Notes'''
`;
}

export async function startFakeWiki({ club = 843, country = 146 } = {}) {
  const goals = { club, country };
  let failing = null;
  const calls = [];

  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://fake');
    const prop = url.searchParams.get('prop');

    const answer = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    calls.push(prop);
    if (failing) return answer(failing, { error: { code: 'fake', info: 'the fake is down' } });

    if (url.searchParams.get('action') !== 'parse' || url.searchParams.get('page') !== 'Cristiano_Ronaldo') {
      return answer(200, { error: { code: 'missingtitle', info: "The page you specified doesn't exist." } });
    }

    if (prop === 'sections') {
      return answer(200, {
        parse: {
          title: 'Cristiano Ronaldo',
          sections: SECTIONS.map((line, index) => ({ line, index: String(index + 1), level: index > 3 ? '3' : '2' })),
        },
      });
    }

    if (prop === 'wikitext' && url.searchParams.get('section') === String(SECTIONS.indexOf('Career statistics') + 1)) {
      return answer(200, { parse: { title: 'Cristiano Ronaldo', wikitext: statsWikitext(goals.club, goals.country) } });
    }

    return answer(200, {
      error: { code: 'invalidsection', info: 'The "section" parameter must be a valid section ID.' },
    });
  });

  await /** @type {Promise<void>} */ (new Promise(resolve => server.listen(0, '127.0.0.1', resolve)));

  return {
    url: `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}/w/api.php`,
    calls,
    set(clubGoals, countryGoals) {
      goals.club = clubGoals;
      goals.country = countryGoals;
    },
    fail(status) {
      failing = status;
    },
    close: () => new Promise(resolve => server.close(resolve)),
  };
}
