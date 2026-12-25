// three.js in native apps, whose engines have no JIT: a few of its functions are replaced while the app is bundled, with the
// same results. Each scene that is opened makes its programs again, and three went through the text of every shader with
// 14 regular expressions, one after the other: a tenth of a second on a slow phone. And a typed array that is made of an
// ordinary one asks its iterator for each number, which takes 20 times as long as `set`.
const fs = require('fs');

const lights = `function replaceLightNums( string, parameters ) {
	let at = string.indexOf( 'NUM_' );
	if ( at < 0 ) return string;
	// the longer ones first: NUM_DIR_LIGHTS isn't in NUM_DIR_LIGHT_SHADOWS, but NUM_SPOT_LIGHT_SHADOWS is in …_WITH_MAPS
	const names = [
		[ 'NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS', parameters.numSpotLightShadowsWithMaps ],
		[ 'NUM_SPOT_LIGHT_SHADOWS', parameters.numSpotLightShadows ],
		[ 'NUM_SPOT_LIGHT_COORDS', parameters.numSpotLightShadows + parameters.numSpotLightMaps - parameters.numSpotLightShadowsWithMaps ],
		[ 'NUM_SPOT_LIGHT_MAPS', parameters.numSpotLightMaps ],
		[ 'NUM_SPOT_LIGHTS', parameters.numSpotLights ],
		[ 'NUM_SUN_LIGHT_SHADOWS', parameters.numSunLightShadows ],
		[ 'NUM_SUN_LIGHTS', parameters.numSunLights ],
		[ 'NUM_DIR_LIGHT_SHADOWS', parameters.numDirLightShadows ],
		[ 'NUM_DIR_LIGHTS', parameters.numDirLights ],
		[ 'NUM_POINT_LIGHT_SHADOWS', parameters.numPointLightShadows ],
		[ 'NUM_POINT_LIGHTS', parameters.numPointLights ],
		[ 'NUM_RECT_AREA_LIGHTS', parameters.numRectAreaLights ],
		[ 'NUM_HEMI_LIGHTS', parameters.numHemiLights ],
		[ 'NUM_LIGHT_PROBE_GRIDS', parameters.numLightProbeGrids ],
	];
	let out = '', from = 0;
	while ( at >= 0 ) {
		let next = at + 4;
		for ( let i = 0; i < names.length; i ++ ) {
			if ( ! string.startsWith( names[ i ][ 0 ], at ) ) continue;
			next = at + names[ i ][ 0 ].length;
			out += string.slice( from, at ) + names[ i ][ 1 ];
			from = next;
			break;
		}
		at = string.indexOf( 'NUM_', next );
	}
	return out + string.slice( from );
}`;

const includes = `const includedChunks = new Map();
function resolveIncludes( string ) {
	let at = string.indexOf( '#include' );
	if ( at < 0 ) return string;
	let out = '', from = 0;
	for ( ; at >= 0; at = string.indexOf( '#include', at + 8 ) ) {
		let line = at;
		while ( line > from && ( string[ line - 1 ] === ' ' || string[ line - 1 ] === '\\t' ) ) line --;
		if ( line > 0 && string[ line - 1 ] !== '\\n' ) continue;
		const match = /^#include +<([\\w\\d./]+)>/.exec( string.slice( at, at + 120 ) );
		if ( ! match ) continue;
		// kept with the text of the chunk: a game may change one
		const chunk = ShaderChunk[ match[ 1 ] ];
		let known = includedChunks.get( match[ 1 ] );
		if ( ! known || known.chunk !== chunk ) {
			known = { chunk, text: includeReplacer( match[ 0 ], match[ 1 ] ) };
			// what is included by a chunk could be changed as well
			if ( chunk.indexOf( '#include' ) < 0 ) includedChunks.set( match[ 1 ], known );
		}
		out += string.slice( from, line ) + known.text;
		from = at + match[ 0 ].length;
	}
	return out + string.slice( from );
}`;

const typed = `function typedOf( Type, array ) {
	if ( ! Array.isArray( array ) ) return new Type( array );
	const typed = new Type( array.length );
	typed.set( array );
	return typed;
}
`;

/** three's own text of a function up to its closing brace at the beginning of a line */
const swap = (text, name, to) => {
  const start = text.indexOf(`\nfunction ${name}(`);
  const end = start < 0 ? -1 : text.indexOf('\n}', start);
  return end < 0 ? text : text.slice(0, start + 1) + to + text.slice(end + 2);
};

/** A version of three in which these places look different is left as it is there. */
const faster = (text, file) => {
  if (/three\.core/.test(file)) {
    const after = text.replace(/super\( new ((?:Uint|Int|Float)\d+Array)\( array \), itemSize, normalized \)/g, 'super( typedOf( $1, array ), itemSize, normalized )');
    return after === text ? text : after + typed;
  }
  let out = text;
  if (/NUM_LIGHT_PROBE_GRIDS\/g, parameters\.numLightProbeGrids \);\s+\}/.test(text) && (text.match(/\.replace\( \/NUM_\w+\/g, (parameters\.num|numSpotLightCoords)/g) || []).length === 15) out = swap(out, 'replaceLightNums', lights);
  if (text.includes('return string.replace( includePattern, includeReplacer );')) out = swap(out, 'resolveIncludes', includes);
  return out;
};
exports.faster = faster;

exports.fasterThree = {
  name: 'lupine-native-three',
  setup(build) {
    build.onLoad({ filter: /[\\/]three[\\/]build[\\/]three\.(module|core)\.js$/ }, (args) => ({ contents: faster(fs.readFileSync(args.path, 'utf8'), args.path), loader: 'js' }));
  },
};
