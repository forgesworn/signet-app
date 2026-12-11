import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// A scheme claim that quietly goes missing from the manifest fails only on the phone (the link opens another
// app or nothing), so pin the custom schemes MainActivity answers to.
describe('AndroidManifest.xml custom-scheme filters', () => {
  const xml = readFileSync(resolve(__dirname, '../../android/app/src/main/AndroidManifest.xml'), 'utf8');
  const filters = [...xml.matchAll(/<intent-filter[^>]*>([\s\S]*?)<\/intent-filter>/g)].map(m => m[1]);

  it.each(['signet-grant', 'nostrconnect'])('MainActivity opens %s:// links (VIEW, DEFAULT, BROWSABLE)', scheme => {
    const hit = filters.find(f => f.includes(`android:scheme="${scheme}"`));
    expect(hit).toBeDefined();
    expect(hit).toContain('android.intent.action.VIEW');
    expect(hit).toContain('android.intent.category.DEFAULT');
    expect(hit).toContain('android.intent.category.BROWSABLE');
    // Inside MainActivity, not another component.
    const activity = xml.slice(xml.indexOf('android:name=".MainActivity"'));
    expect(activity.indexOf(`android:scheme="${scheme}"`)).toBeGreaterThan(-1);
    expect(activity.indexOf(`android:scheme="${scheme}"`)).toBeLessThan(activity.indexOf('</activity>'));
  });

  it('does not make the nostrconnect claim a verified App Link', () => {
    const hit = filters.find(f => f.includes('android:scheme="nostrconnect"'))!;
    expect(hit).not.toContain('autoVerify');
  });
});
