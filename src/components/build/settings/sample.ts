/**
 * Browser preview only: a small, plausible set of settings files for a build,
 * held in memory by stores/gameSettings.ts.
 */
import type { Build, ContentItem } from "@/data/types";
import { MC_OPTIONS, QUOTED_KEYS, VANILLA_KEYS } from "./mcOptions";

/** Shader pack file name for a content item (the browser sample has none). */
export function shaderFileName(c: Pick<ContentItem, "name" | "fileName" | "version">): string {
  if (c.fileName) return c.fileName.replace(/\.disabled$/i, "");
  return `${c.name.replace(/[^A-Za-z0-9]+/g, "")}_${c.version || "1.0"}.zip`;
}

const MODERN_SKIP = new Set(["fancyGraphics", "cloudRange", "chatDelay", "operatorItemsTab", "directionalAudio"]);

function optionsTxt(build: Build): string {
  const lines: string[] = ["version:3955"];
  const values: Record<string, string> = {};
  for (const o of MC_OPTIONS) if (!MODERN_SKIP.has(o.key)) values[o.key] = o.def;
  Object.assign(values, build.options);
  for (const [k, v] of Object.entries(values)) lines.push(`${k}:${QUOTED_KEYS.has(k) && !v.startsWith('"') ? JSON.stringify(v) : v}`);
  lines.push('resourcePacks:["vanilla","fabric"]', "incompatibleResourcePacks:[]", 'lastServer:play.example.net', 'tutorialStep:"none"');
  for (const [k, v] of Object.entries(VANILLA_KEYS)) lines.push(`key_${k}:${k === "key.sprint" ? "key.keyboard.r" : v}`);
  if (build.loader !== "vanilla") {
    lines.push("key_key.jei.showRecipe:key.keyboard.r", "key_key.jei.showUses:key.keyboard.u", "key_key.jei.bookmark:key.keyboard.a");
    if (build.loader === "forge" || build.loader === "neoforge") lines.push("key_key.create.toolmenu:key.keyboard.left.alt", "key_key.create.rotate_menu:key.keyboard.unknown");
    else lines.push("key_iris.keybind.reload:key.keyboard.r", "key_iris.keybind.toggleShaders:key.keyboard.k", "key_key.sodium.toggle_fog:key.keyboard.unknown");
  }
  return lines.join("\n") + "\n";
}

const SODIUM = `{
  "quality": {
    "weather_quality": "DEFAULT",
    "leaves_quality": "DEFAULT",
    "enable_vignette": true
  },
  "advanced": {
    "enable_memory_tracing": false,
    "use_advanced_staging_buffers": true,
    "cpu_render_ahead_limit": 3
  },
  "performance": {
    "chunk_builder_threads": 0,
    "always_defer_chunk_updates_v2": true,
    "animate_only_visible_textures": true,
    "use_entity_culling": true,
    "use_fog_occlusion": true,
    "use_block_face_culling": true,
    "use_no_error_g_l_context": true
  },
  "notifications": {
    "has_cleared_donation_button": false,
    "has_seen_more_options_toast": true
  }
}
`;

const LITHIUM = `# This is the configuration file for Lithium.
# This file exists for debugging purposes and should not be configured otherwise.
#
# Each option below disables a group of patches. Set it to false to turn it off.
mixin.ai.pathing=true
mixin.alloc.chunk_random=true
mixin.chunk.serialization=true
mixin.entity.collisions=true
`;

const MODMENU = `{
  "sorting": "ascending",
  "count_libraries": true,
  "compact_list": false,
  "count_children": true,
  "mods_button_style": "classic",
  "game_menu_button_style": "replace_bugs",
  "count_hidden_mods": true,
  "mod_count_location": "title_screen",
  "hide_mod_links": false,
  "show_libraries": false,
  "hide_mod_license": false,
  "hide_badges": false,
  "hide_mod_credits": false,
  "easter_eggs": true,
  "random_java_colors": false,
  "translate_names": true,
  "translate_descriptions": true,
  "update_checker": true,
  "button_update_badge": true,
  "update_channel": "release",
  "quick_configure": true,
  "modify_title_screen": true,
  "modify_game_menu": true,
  "hide_config_buttons": false,
  "config_mode": false,
  "disable_drag_and_drop": false,
  "hidden_mods": [],
  "hidden_configs": [],
  "disable_update_checker": []
}
`;

const JEI = `[advanced]
\t# Description: Move the JEI search bar to the bottom center of the screen.
\t# Valid Values: [true, false]
\t# Default Value: false
\tcenterSearch = false

\t# Description: Max number of recipe columns.
\t# Valid Values: Any integer from 1 to 1000
\t# Default Value: 100
\tmaxColumns = 100

\t# Description: Max number of recipe rows.
\tmaxRecipeGuiHeight = 350

[input]
\t# Description: Number of milliseconds before a long mouse click is considered a drag operation.
\tdragDelayInMilliseconds = 150

\t# Description: Scroll rate for scrolling the mouse wheel in smooth-scrolling scroll boxes.
\tsmoothScrollRate = 9

[sorting]
\tIngredientSortStages = MOD_NAME, INGREDIENT_TYPE, CREATIVE_MENU
`;

const IRIS = (pack: string | null) => `#This file stores configuration options for Iris, such as the currently active shaderpack
#${new Date(Date.now() - 3 * 864e5).toUTCString()}
colorSpace=SRGB
disableUpdateMessage=false
enableDebugOptions=false
enableShaders=${pack ? "true" : "false"}
maxShadowRenderDistance=32
shaderPack=${pack ?? ""}
`;

const CREATE_CLIENT = `
#.
#Client-only settings - If you're looking for general settings, look inside your worlds serverconfig folder!
[client]
\t#.
\t#Show item descriptions on Shift and controls on Ctrl.
\tenableTooltips = true
\t#.
\t#Display a tooltip when looking at overstressed components.
\tenableOverstressedTooltip = true
\t#.
\t#Log a stack-trace when rendering issues happen within a moving contraption.
\texplainRenderErrors = false
\t#.
\t#Higher density means more spawned particles.
\t#Range: 0.0 ~ 1.0
\tfanParticleDensity = 0.5
\t#.
\t#[in Blocks]
\t#Maximum Distance to the player at which items in Blocks' filter slots will be displayed
\t#Range: 1.0 ~ 32.0
\tfilterItemRenderDistance = 10.0
\t#.
\t#Choose the menu row that the Create config button appears on in the main menu
\t#Set to 0 to disable the button altogether
\t#Range: 0 ~ 4
\tmainMenuConfigButtonRow = 2

\t#.
\t#Configure your vision range when submerged in Create's custom fluids
\t[client.fluidFogSettings]
\t\t#.
\t\t#The vision range through honey will be multiplied by this factor
\t\t#Range: 0.125 ~ 256.0
\t\thoney = 1.0
\t\t#.
\t\t#The vision range though chocolate will be multiplied by this factor
\t\t#Range: 0.125 ~ 256.0
\t\tchocolate = 1.0

\t#.
\t#Settings for the Goggle Overlay
\t[client.goggleOverlay]
\t\t#.
\t\t#Allowed Values: TOP_LEFT, TOP_RIGHT, BOTTOM_LEFT, BOTTOM_RIGHT
\t\toverlayPosition = "TOP_LEFT"
\t\t#.
\t\t#Enable this to use your custom colors for the Goggle- and Hover- Overlay
\t\tcustomColorsOverlay = false
\t\t#.
\t\t#Range: -2147483648 ~ 2147483647
\t\tcustomBackgroundOverlay = -267386864

[sound]
\t#.
\t#Make cogs rumble and machines clatter.
\tenableAmbientSounds = true
\t#.
\t#Maximum volume modifier of Ambient noise
\t#Range: 0.0 ~ 1.0
\tambientVolumeCap = 0.10000000149011612
`;

const CREATE_COMMON = `
#.
#Modify Create's impact on your terrain
[worldgen]
\t#.
\t#Prevents all worldgen added by Create from taking effect
\tdisableWorldGen = false
\t#.
\t#Forward caught TileEntityExceptions to the log at debug level.
\tlogTeErrors = false
`;

const LOADER_CLIENT = (neo: boolean) => `
#Client only settings, mostly things related to rendering
[client]
\t#Enable Forge to queue all chunk updates to the Chunk Update thread.
\t#May increase FPS significantly, but may also cause weird rendering lag.
\t#Not recommended for computers without a significant number of cores available.
\talwaysSetupTerrainOffThread = false
\t#EXPERIMENTAL: Enable the Forge block rendering pipeline - fixes the lighting of custom models.
\texperimentalForgeLightPipelineEnabled = false
\t#When enabled, Forge will show any warnings that occurred during loading.
\tshowLoadWarnings = true
\t#Set to true to use a combined DEPTH_STENCIL attachment instead of two separate ones.
\tuseCombinedDepthStencilAttachment = false
\t#[DEPRECATED] Does nothing anymore, IPv6 addresses will be compressed always
\tcompressLanIPv6Addresses = true
${neo ? "\t#When enabled, a slightly biased Direction#getNearest calculation will be used to prevent normal fighting on 45 degree angle faces.\n\tcalculateAllNormals = false\n" : ""}`;

const EMBEDDIUM = `{
  "quality": {
    "weather_quality": "DEFAULT",
    "leaves_quality": "DEFAULT",
    "enable_vignette": true,
    "use_quad_normals_for_shading": false
  },
  "advanced": {
    "enable_memory_tracing": false,
    "use_advanced_staging_buffers": true,
    "disable_incompatible_mod_warnings": false,
    "cpu_render_ahead_limit": 3
  },
  "performance": {
    "chunk_builder_threads": 0,
    "always_defer_chunk_updates_v2": true,
    "animate_only_visible_textures": true,
    "use_entity_culling": true,
    "use_fog_occlusion": true,
    "use_block_face_culling": true,
    "use_compact_vertex_format": true,
    "use_translucent_face_sorting_v2": true,
    "use_no_error_g_l_context": true
  }
}
`;

const SHADER_OPTS = `SHADOW_QUALITY=1.0
SHADOW_DISTANCE=192
BLOOM_STRENGTH=0.10
WATER_STYLE_DEFINE=-1
CLOUD_STYLE_DEFINE=2
SSAO=true
`;

const OPTIFINE_SHADERS = (pack: string | null) => `clouds=Default
oldHandLight=Default
oldLighting=Default
shaderPack=${pack ?? "OFF"}
`;

/** Files for one build, keyed by relative path. */
export function sampleFiles(build: Build, shaders: ContentItem[]): Record<string, string> {
  const files: Record<string, string> = { "options.txt": optionsTxt(build) };
  const active = shaders.find((s) => s.enabled) ?? null;
  const activeFile = active ? shaderFileName(active) : null;
  if (active && activeFile) files[`shaderpacks/${activeFile}.txt`] = SHADER_OPTS;
  switch (build.loader) {
    case "fabric":
    case "quilt":
      files["config/sodium-options.json"] = SODIUM;
      files["config/lithium.properties"] = LITHIUM;
      files["config/modmenu.json"] = MODMENU;
      files["config/jei/jei-client.ini"] = JEI;
      files["config/iris.properties"] = IRIS(activeFile);
      break;
    case "forge":
    case "neoforge": {
      const neo = build.loader === "neoforge";
      files[`config/${neo ? "neoforge" : "forge"}-client.toml`] = LOADER_CLIENT(neo);
      files["config/create-client.toml"] = CREATE_CLIENT;
      files["config/create-common.toml"] = CREATE_COMMON;
      files["config/embeddium-options.json"] = EMBEDDIUM;
      files["config/jei/jei-client.ini"] = JEI;
      files["defaultconfigs/create-server.toml"] = `#.\n#Parameters and abilities of Create's kinetic mechanisms\n[kinetics]\n\t#.\n\t#Range: 1 ~ 256\n\tmaxBeltLength = 20\n\t#.\n\t#Range: 1 ~ 256\n\tmaxChassisRange = 16\n`;
      if (neo) files["config/iris.properties"] = IRIS(activeFile);
      else files["optionsshaders.txt"] = OPTIFINE_SHADERS(activeFile);
      break;
    }
    default:
      break;
  }
  return files;
}
