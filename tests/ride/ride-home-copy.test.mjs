import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import Home from '../../src/app/page.tsx';

test('home describes the citywide game, optional Central pilot and access requirement',()=>{
 const html=renderToStaticMarkup(createElement(Home));
 assert.doesNotMatch(html,/CENTRAL RIDING SECTOR|mapped central streets|in central Bengaluru/i);
 assert.match(html,/Citywide free ride within the mapped municipal boundary/);
 assert.match(html,/No account signup; access passcode required/);
 assert.match(html,/href="\/play\?world=central"[^>]*>Central pilot/);
 for(const path of ['/play','/explore','/cinematic'])assert.ok(html.includes('href="'+path+'"'),path);
 assert.match(html,/some structures are scenery only/);
 assert.match(html,/Traffic and pedestrians are simulated/);
 assert.match(html,/https:\/\/www.openstreetmap.org\/copyright/);
});
