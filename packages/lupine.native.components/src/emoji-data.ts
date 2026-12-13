// The emoji of EmojiPicker by category: "emoji name and words" separated by |; a * in front: it takes a skin tone.
const raw: [id: string, name: string, icon: string, list: string][] = [
  [
    'smileys', 'Smileys', '😀',
    '😀 grinning face smile happy|😃 grinning big eyes smile|😄 grinning smiling eyes|😁 beaming grin|😆 laughing squinting|😅 sweat smile nervous|🤣 rolling floor laughing rofl|😂 tears of joy laugh lol|' +
      '🙂 slightly smiling|🙃 upside down|😉 wink|😊 smiling blush|😇 halo angel innocent|🥰 hearts love adore|😍 heart eyes love|🤩 star struck wow|😘 kiss blow|😗 kissing|😚 kissing closed eyes|😙 kissing smiling eyes|' +
      '😋 yum delicious tongue|😛 tongue out|😜 winking tongue crazy|🤪 zany goofy|😝 squinting tongue|🤑 money mouth rich|🤗 hugging hug|🤭 hand over mouth oops|🤫 shushing quiet secret|🤔 thinking hmm|' +
      '🤐 zipper mouth|🤨 raised eyebrow doubt|😐 neutral|😑 expressionless|😶 no mouth silent|😏 smirk|😒 unamused|🙄 rolling eyes|😬 grimacing awkward|🤥 lying pinocchio|😌 relieved calm|😔 pensive sad|' +
      '😪 sleepy|🤤 drooling|😴 sleeping zzz|😷 mask sick|🤒 thermometer fever ill|🤕 bandage hurt|🤢 nauseated sick|🤮 vomiting|🤧 sneezing cold|🥵 hot sweat|🥶 cold freezing|🥴 woozy dizzy|😵 dizzy|🤯 exploding head mind blown|' +
      '🤠 cowboy|🥳 party celebrate birthday|😎 cool sunglasses|🤓 nerd glasses|🧐 monocle curious|😕 confused|😟 worried|🙁 slightly frowning|☹️ frowning sad|😮 open mouth surprised|😯 hushed|😲 astonished shocked|😳 flushed embarrassed|' +
      '🥺 pleading puppy eyes|😦 frowning open mouth|😧 anguished|😨 fearful scared|😰 anxious sweat|😥 sad relieved|😢 crying tear|😭 sobbing loudly crying|😱 screaming fear|😖 confounded|😣 persevering|😞 disappointed|' +
      '😓 downcast sweat|😩 weary tired|😫 tired|🥱 yawning bored|😤 triumph huff|😡 pouting angry rage|😠 angry mad|🤬 cursing swearing|😈 smiling devil|👿 angry devil imp|💀 skull dead|☠️ skull crossbones|' +
      '💩 poop|🤡 clown|👹 ogre|👺 goblin|👻 ghost boo|👽 alien|👾 space invader game|🤖 robot bot|😺 grinning cat|😸 cat smile|😹 cat tears joy|😻 cat heart eyes|😼 cat smirk|😽 cat kiss|🙀 weary cat|😿 crying cat|😾 pouting cat|' +
      '🙈 see no evil monkey|🙉 hear no evil monkey|🙊 speak no evil monkey|💋 kiss mark lips|💌 love letter|💘 heart arrow|💝 heart ribbon gift|💖 sparkling heart|💗 growing heart|💓 beating heart|💞 revolving hearts|💕 two hearts|' +
      '❣️ heart exclamation|💔 broken heart|❤️ red heart love|🧡 orange heart|💛 yellow heart|💚 green heart|💙 blue heart|💜 purple heart|🤎 brown heart|🖤 black heart|🤍 white heart|💯 hundred points perfect|💢 anger|💥 collision boom|💫 dizzy star|💦 sweat droplets|💨 dashing away|💬 speech balloon|💭 thought balloon|💤 zzz sleep',
  ],
  [
    'people', 'People', '👋',
    '*👋 waving hand hello bye|*🤚 raised back of hand|*🖐️ hand fingers splayed|*✋ raised hand stop high five|*🖖 vulcan salute|*👌 ok hand perfect|*🤌 pinched fingers|*🤏 pinching small|*✌️ victory peace|*🤞 crossed fingers luck|' +
      '*🤟 love you gesture|*🤘 rock on horns|*🤙 call me hand|*👈 pointing left|*👉 pointing right|*👆 pointing up|*👇 pointing down|*☝️ index pointing up|*👍 thumbs up like yes|*👎 thumbs down dislike no|*✊ raised fist|*👊 fist bump punch|' +
      '*🤛 left fist|*🤜 right fist|*👏 clapping applause|*🙌 raising hands hooray|*👐 open hands|*🤲 palms up together|🤝 handshake deal|*🙏 folded hands please thanks pray|*✍️ writing hand|*💅 nail polish|*🤳 selfie|*💪 flexed biceps strong muscle|' +
      '🧠 brain smart|👀 eyes look|👁️ eye|👅 tongue|👄 mouth|*👶 baby|*🧒 child|*👦 boy|*👧 girl|*🧑 person|*👱 blond person|*👨 man|*🧔 bearded person|*👩 woman|*🧓 older person|*👴 old man|*👵 old woman|' +
      '*🙍 person frowning|*🙎 person pouting|*🙅 person gesturing no|*🙆 person gesturing ok|*💁 person tipping hand|*🙋 person raising hand|*🧏 deaf person|*🙇 person bowing|*🤦 facepalm|*🤷 shrug|' +
      '*👮 police officer|*🕵️ detective|*💂 guard|*👷 construction worker|*🤴 prince|*👸 princess|*👳 person turban|*🤵 person tuxedo|*👰 person veil bride|*🤰 pregnant woman|*🤱 breast feeding|*👼 baby angel|*🎅 santa claus christmas|' +
      '*🦸 superhero|*🦹 supervillain|*🧙 mage wizard|*🧚 fairy|*🧛 vampire|*🧜 merperson|*🧝 elf|🧞 genie|🧟 zombie|*💆 person getting massage|*💇 person getting haircut|*🚶 person walking|*🧍 person standing|*🏃 person running|' +
      '*💃 woman dancing|*🕺 man dancing|👯 people bunny ears|*🧘 person lotus yoga|👫 woman and man holding hands couple|👪 family|🗣️ speaking head|👤 bust silhouette|👥 busts silhouette|👣 footprints',
  ],
  [
    'nature', 'Animals and nature', '🐶',
    '🐶 dog face puppy|🐱 cat face kitten|🐭 mouse face|🐹 hamster|🐰 rabbit bunny|🦊 fox|🐻 bear|🐼 panda|🐨 koala|🐯 tiger face|🦁 lion|🐮 cow face|🐷 pig face|🐸 frog|🐵 monkey face|🐔 chicken|🐧 penguin|🐦 bird|🐤 baby chick|' +
      '🦆 duck|🦅 eagle|🦉 owl|🦇 bat|🐺 wolf|🐗 boar|🐴 horse face|🦄 unicorn|🐝 honeybee bee|🐛 bug caterpillar|🦋 butterfly|🐌 snail|🐞 lady beetle ladybug|🐜 ant|🕷️ spider|🦂 scorpion|🐢 turtle|🐍 snake|🦎 lizard|🦖 t-rex dinosaur|' +
      '🦕 sauropod dinosaur|🐙 octopus|🦑 squid|🦐 shrimp|🦀 crab|🐡 blowfish|🐠 tropical fish|🐟 fish|🐬 dolphin|🐳 spouting whale|🐋 whale|🦈 shark|🐊 crocodile|🐅 tiger|🐆 leopard|🦓 zebra|🦍 gorilla|🐘 elephant|🦛 hippopotamus|' +
      '🦏 rhinoceros|🐪 camel|🦒 giraffe|🦘 kangaroo|🐃 water buffalo|🐄 cow|🐎 horse|🐖 pig|🐏 ram|🐑 ewe sheep|🐐 goat|🦌 deer|🐕 dog|🐈 cat|🐓 rooster|🦃 turkey|🦚 peacock|🦜 parrot|🦢 swan|🦩 flamingo|🕊️ dove peace|🐇 rabbit|' +
      '🦝 raccoon|🦨 skunk|🦡 badger|🦦 otter|🦥 sloth|🐁 mouse|🐀 rat|🐿️ chipmunk squirrel|🦔 hedgehog|🐾 paw prints|🐉 dragon|🐲 dragon face|🌵 cactus|🎄 christmas tree|🌲 evergreen tree|🌳 deciduous tree|🌴 palm tree|🌱 seedling|' +
      '🌿 herb|☘️ shamrock|🍀 four leaf clover luck|🎍 pine decoration|🎋 tanabata tree|🍃 leaf fluttering wind|🍂 fallen leaf autumn|🍁 maple leaf|🍄 mushroom|🌾 sheaf of rice|💐 bouquet flowers|🌷 tulip|🌹 rose|🥀 wilted flower|' +
      '🌺 hibiscus|🌸 cherry blossom|🌼 blossom|🌻 sunflower|🌞 sun with face|🌝 full moon face|🌛 first quarter moon face|🌚 new moon face|🌕 full moon|🌙 crescent moon|🌎 globe americas earth|🌍 globe europe africa|🌏 globe asia|' +
      '🪐 ringed planet saturn|💫 dizzy|⭐ star|🌟 glowing star|✨ sparkles|⚡ high voltage lightning|☄️ comet|💥 collision|🔥 fire hot lit|🌪️ tornado|🌈 rainbow|☀️ sun|🌤️ sun small cloud|⛅ sun behind cloud|🌥️ sun behind large cloud|' +
      '☁️ cloud|🌦️ sun behind rain cloud|🌧️ cloud rain|⛈️ cloud lightning rain storm|🌩️ cloud lightning|🌨️ cloud snow|❄️ snowflake|☃️ snowman|⛄ snowman without snow|🌬️ wind face|💨 dashing away|💧 droplet water|💦 sweat droplets|☔ umbrella rain|🌊 water wave ocean',
  ],
  [
    'food', 'Food and drink', '🍔',
    '🍏 green apple|🍎 red apple|🍐 pear|🍊 tangerine orange|🍋 lemon|🍌 banana|🍉 watermelon|🍇 grapes|🍓 strawberry|🫐 blueberries|🍈 melon|🍒 cherries|🍑 peach|🥭 mango|🍍 pineapple|🥥 coconut|🥝 kiwi fruit|🍅 tomato|' +
      '🍆 eggplant|🥑 avocado|🥦 broccoli|🥬 leafy green|🥒 cucumber|🌶️ hot pepper chili|🌽 ear of corn|🥕 carrot|🧄 garlic|🧅 onion|🥔 potato|🍠 roasted sweet potato|🥐 croissant|🥯 bagel|🍞 bread|🥖 baguette|🥨 pretzel|🧀 cheese|' +
      '🥚 egg|🍳 cooking fried egg|🧈 butter|🥞 pancakes|🧇 waffle|🥓 bacon|🥩 cut of meat steak|🍗 poultry leg chicken|🍖 meat on bone|🌭 hot dog|🍔 hamburger burger|🍟 french fries|🍕 pizza|🥪 sandwich|🥙 stuffed flatbread|' +
      '🧆 falafel|🌮 taco|🌯 burrito|🥗 green salad|🥘 shallow pan of food paella|🍝 spaghetti pasta|🍜 steaming bowl noodles ramen|🍲 pot of food stew|🍛 curry rice|🍣 sushi|🍱 bento box|🥟 dumpling|🍤 fried shrimp tempura|' +
      '🍙 rice ball|🍚 cooked rice|🍘 rice cracker|🍥 fish cake|🥠 fortune cookie|🥮 moon cake|🍢 oden|🍡 dango|🍧 shaved ice|🍨 ice cream|🍦 soft ice cream|🥧 pie|🧁 cupcake|🍰 shortcake cake|🎂 birthday cake|🍮 custard pudding|' +
      '🍭 lollipop candy|🍬 candy|🍫 chocolate bar|🍿 popcorn|🍩 doughnut donut|🍪 cookie|🌰 chestnut|🥜 peanuts|🍯 honey pot|🥛 glass of milk|🍼 baby bottle|☕ hot beverage coffee tea|🍵 teacup tea|🧃 beverage box juice|🥤 cup with straw soda|' +
      '🧋 bubble tea boba|🍶 sake|🍺 beer mug|🍻 clinking beer mugs cheers|🥂 clinking glasses champagne|🍷 wine glass|🥃 tumbler glass whisky|🍸 cocktail glass martini|🍹 tropical drink|🧉 mate|🍾 bottle popping cork|🧊 ice|🥄 spoon|🍴 fork and knife|🍽️ plate cutlery|🥢 chopsticks',
  ],
  [
    'activity', 'Activities', '⚽',
    '⚽ soccer ball football|🏀 basketball|🏈 american football|⚾ baseball|🥎 softball|🎾 tennis|🏐 volleyball|🏉 rugby football|🥏 flying disc frisbee|🎱 pool 8 ball billiards|🪀 yo-yo|🏓 ping pong table tennis|🏸 badminton|🏒 ice hockey|' +
      '🏑 field hockey|🥍 lacrosse|🏏 cricket game|🥅 goal net|⛳ flag in hole golf|🪁 kite|🏹 bow and arrow archery|🎣 fishing pole|🤿 diving mask|🥊 boxing glove|🥋 martial arts uniform|🎽 running shirt|🛹 skateboard|🛼 roller skate|' +
      '🛷 sled|⛸️ ice skate|🥌 curling stone|🎿 skis|⛷️ skier|🏂 snowboarder|*🏋️ person lifting weights gym|🤼 people wrestling|*🤸 person cartwheeling|⛹️ person bouncing ball|🤺 person fencing|*🤾 person playing handball|*🏌️ person golfing|' +
      '*🏇 horse racing|*🧘 person in lotus position meditation|*🏄 person surfing|*🏊 person swimming|*🤽 person playing water polo|*🚣 person rowing boat|*🧗 person climbing|*🚵 person mountain biking|*🚴 person biking cycling|🏆 trophy winner|' +
      '🥇 1st place medal gold|🥈 2nd place medal silver|🥉 3rd place medal bronze|🏅 sports medal|🎖️ military medal|🏵️ rosette|🎗️ reminder ribbon|🎫 ticket|🎟️ admission tickets|🎪 circus tent|🤹 person juggling|🎭 performing arts theater|' +
      '🩰 ballet shoes|🎨 artist palette art|🎬 clapper board movie film|🎤 microphone sing karaoke|🎧 headphone music|🎼 musical score|🎹 musical keyboard piano|🥁 drum|🎷 saxophone|🎺 trumpet|🎸 guitar|🪕 banjo|🎻 fiddle|' +
      '🎲 game die dice|♟️ chess pawn|🎯 direct hit bullseye target|🎳 bowling|🎮 video game controller|🎰 slot machine|🧩 puzzle piece jigsaw|🎉 party popper tada celebration|🎊 confetti ball|🎈 balloon|🎁 wrapped gift present|🎀 ribbon|🎃 jack-o-lantern halloween|🎆 fireworks|🎇 sparkler',
  ],
  [
    'travel', 'Travel and places', '🚗',
    '🚗 automobile car|🚕 taxi|🚙 sport utility vehicle suv|🚌 bus|🚎 trolleybus|🏎️ racing car|🚓 police car|🚑 ambulance|🚒 fire engine|🚐 minibus van|🛻 pickup truck|🚚 delivery truck|🚛 articulated lorry|🚜 tractor|🛵 motor scooter|' +
      '🏍️ motorcycle|🚲 bicycle bike|🛴 kick scooter|🚨 police car light siren|🚔 oncoming police car|🚍 oncoming bus|🚘 oncoming automobile|🚖 oncoming taxi|🚡 aerial tramway|🚠 mountain cableway|🚟 suspension railway|🚃 railway car|' +
      '🚋 tram car|🚞 mountain railway|🚝 monorail|🚄 high-speed train|🚅 bullet train|🚈 light rail|🚂 locomotive steam|🚆 train|🚇 metro subway|🚊 tram|🚉 station|✈️ airplane plane flight|🛫 airplane departure|🛬 airplane arrival|🛩️ small airplane|' +
      '💺 seat|🛰️ satellite|🚀 rocket launch|🛸 flying saucer ufo|🚁 helicopter|🛶 canoe|⛵ sailboat|🚤 speedboat|🛥️ motor boat|🛳️ passenger ship cruise|⛴️ ferry|🚢 ship|⚓ anchor|⛽ fuel pump gas|🚧 construction|🚦 vertical traffic light|' +
      '🚥 horizontal traffic light|🗺️ world map|🗿 moai|🗽 statue of liberty|🗼 tokyo tower|🏰 castle|🏯 japanese castle|🏟️ stadium|🎡 ferris wheel|🎢 roller coaster|🎠 carousel horse|⛲ fountain|⛱️ umbrella on ground beach|🏖️ beach with umbrella|' +
      '🏝️ desert island|🏜️ desert|🌋 volcano|⛰️ mountain|🏔️ snow-capped mountain|🗻 mount fuji|🏕️ camping|⛺ tent|🏠 house home|🏡 house with garden|🏘️ houses|🏚️ derelict house|🏗️ building construction|🏭 factory|🏢 office building|🏬 department store|' +
      '🏣 japanese post office|🏤 post office|🏥 hospital|🏦 bank|🏨 hotel|🏪 convenience store|🏫 school|🏩 love hotel|💒 wedding|🏛️ classical building|⛪ church|🕌 mosque|🕍 synagogue|🛕 hindu temple|🕋 kaaba|⛩️ shinto shrine|' +
      '🌁 foggy|🌃 night with stars|🏙️ cityscape|🌄 sunrise over mountains|🌅 sunrise|🌆 cityscape at dusk|🌇 sunset|🌉 bridge at night|🎑 moon viewing ceremony|🏞️ national park|🌌 milky way|🗾 map of japan|🧭 compass',
  ],
  [
    'objects', 'Objects', '💡',
    '⌚ watch|📱 mobile phone|📲 mobile phone with arrow|💻 laptop computer|⌨️ keyboard|🖥️ desktop computer|🖨️ printer|🖱️ computer mouse|🖲️ trackball|🕹️ joystick|💽 computer disk|💾 floppy disk save|💿 optical disk cd|📀 dvd|' +
      '📷 camera|📸 camera with flash|📹 video camera|🎥 movie camera|📞 telephone receiver|☎️ telephone|📟 pager|📠 fax machine|📺 television tv|📻 radio|🎙️ studio microphone|⏱️ stopwatch|⏲️ timer clock|⏰ alarm clock|🕰️ mantelpiece clock|' +
      '⌛ hourglass done|⏳ hourglass not done|📡 satellite antenna|🔋 battery|🔌 electric plug|💡 light bulb idea|🔦 flashlight|🕯️ candle|🧯 fire extinguisher|💸 money with wings|💵 dollar banknote|💴 yen banknote|💶 euro banknote|' +
      '💷 pound banknote|💰 money bag|💳 credit card|💎 gem stone diamond|⚖️ balance scale|🧰 toolbox|🔧 wrench|🔨 hammer|⚒️ hammer and pick|🛠️ hammer and wrench tools|⛏️ pick|🔩 nut and bolt|⚙️ gear settings|🧱 brick|⛓️ chains|🧲 magnet|' +
      '🔫 water pistol|💣 bomb|🧨 firecracker|🪓 axe|🔪 kitchen knife|🗡️ dagger|⚔️ crossed swords|🛡️ shield|🔮 crystal ball|🧿 nazar amulet|📿 prayer beads|💈 barber pole|⚗️ alembic|🔭 telescope|🔬 microscope|🩹 adhesive bandage|' +
      '🩺 stethoscope|💊 pill medicine|💉 syringe vaccine|🧬 dna|🦠 microbe virus|🧫 petri dish|🧪 test tube|🌡️ thermometer|🧹 broom|🧺 basket|🧻 roll of paper|🚽 toilet|🚿 shower|🛁 bathtub|🧼 soap|🧽 sponge|🧴 lotion bottle|🛎️ bellhop bell|' +
      '🔑 key|🗝️ old key|🚪 door|🪑 chair|🛋️ couch and lamp|🛏️ bed|🧸 teddy bear|🖼️ framed picture|🛍️ shopping bags|🛒 shopping cart|🎁 wrapped gift|✉️ envelope|📩 envelope with arrow|📨 incoming envelope|📧 e-mail|💌 love letter|' +
      '📥 inbox tray|📤 outbox tray|📦 package box|🏷️ label tag|📪 closed mailbox|📬 open mailbox|📮 postbox|📜 scroll|📃 page with curl|📄 page facing up document|📑 bookmark tabs|🧾 receipt|📊 bar chart|📈 chart increasing|📉 chart decreasing|' +
      '🗒️ spiral notepad|🗓️ spiral calendar|📆 tear-off calendar|📅 calendar|🗑️ wastebasket trash|📇 card index|🗃️ card file box|🗳️ ballot box|🗄️ file cabinet|📋 clipboard|📁 file folder|📂 open file folder|🗂️ card index dividers|🗞️ rolled-up newspaper|' +
      '📰 newspaper|📓 notebook|📔 notebook decorative cover|📒 ledger|📕 closed book|📗 green book|📘 blue book|📙 orange book|📚 books|📖 open book read|🔖 bookmark|🔗 link|📎 paperclip|🖇️ linked paperclips|📐 triangular ruler|📏 straight ruler|' +
      '🧮 abacus|📌 pushpin pin|📍 round pushpin location|✂️ scissors|🖊️ pen|🖋️ fountain pen|✒️ black nib|🖌️ paintbrush|🖍️ crayon|📝 memo note|✏️ pencil|🔍 magnifying glass left search|🔎 magnifying glass right|🔏 locked with pen|' +
      '🔐 locked with key|🔒 locked lock|🔓 unlocked',
  ],
  [
    'symbols', 'Symbols', '❤️',
    '❤️ red heart|🧡 orange heart|💛 yellow heart|💚 green heart|💙 blue heart|💜 purple heart|🖤 black heart|🤍 white heart|🤎 brown heart|💔 broken heart|❣️ heart exclamation|💕 two hearts|☮️ peace symbol|✝️ latin cross|☪️ star and crescent|' +
      '🕉️ om|☸️ wheel of dharma|✡️ star of david|☯️ yin yang|☦️ orthodox cross|🛐 place of worship|⛎ ophiuchus|♈ aries|♉ taurus|♊ gemini|♋ cancer|♌ leo|♍ virgo|♎ libra|♏ scorpio|♐ sagittarius|♑ capricorn|♒ aquarius|♓ pisces|' +
      '🆔 id button|⚛️ atom symbol|☢️ radioactive|☣️ biohazard|📴 mobile phone off|📳 vibration mode|✴️ eight-pointed star|🆚 vs button|💮 white flower|🉐 bargain|㊙️ secret|㊗️ congratulations|🅰️ a button blood type|🅱️ b button|🆎 ab button|' +
      '🆑 cl button|🅾️ o button|🆘 sos button help|❌ cross mark no wrong|⭕ hollow red circle|🛑 stop sign|⛔ no entry|📛 name badge|🚫 prohibited|💯 hundred points|💢 anger symbol|♨️ hot springs|🚷 no pedestrians|🚯 no littering|' +
      '🚳 no bicycles|🚱 non-potable water|🔞 no one under eighteen|📵 no mobile phones|🚭 no smoking|❗ exclamation mark|❕ white exclamation mark|❓ question mark|❔ white question mark|‼️ double exclamation mark|⁉️ exclamation question mark|' +
      '🔅 dim button|🔆 bright button|〽️ part alternation mark|⚠️ warning|🚸 children crossing|🔱 trident emblem|⚜️ fleur-de-lis|🔰 japanese beginner|♻️ recycling symbol|✅ check mark button done yes|🈯 reserved|💹 chart increasing with yen|' +
      '❇️ sparkle|✳️ eight-spoked asterisk|❎ cross mark button|🌐 globe with meridians web|💠 diamond with a dot|Ⓜ️ circled m|🌀 cyclone|💤 zzz|🏧 atm sign|🚾 water closet wc|♿ wheelchair symbol|🅿️ p button parking|🛗 elevator|' +
      '🚹 men’s room|🚺 women’s room|🚼 baby symbol|🚻 restroom|🚮 litter in bin sign|🎦 cinema|📶 antenna bars signal|🈁 here button|🔣 input symbols|ℹ️ information|🔤 input latin letters|🔡 input latin lowercase|🔠 input latin uppercase|' +
      '🆖 ng button|🆗 ok button|🆙 up! button|🆒 cool button|🆕 new button|🆓 free button|0️⃣ keycap 0|1️⃣ keycap 1|2️⃣ keycap 2|3️⃣ keycap 3|4️⃣ keycap 4|5️⃣ keycap 5|6️⃣ keycap 6|7️⃣ keycap 7|8️⃣ keycap 8|9️⃣ keycap 9|🔟 keycap 10|' +
      '🔢 input numbers|#️⃣ keycap hash|*️⃣ keycap asterisk|▶️ play button|⏸️ pause button|⏯️ play or pause button|⏹️ stop button|⏺️ record button|⏭️ next track button|⏮️ last track button|⏩ fast-forward button|⏪ fast reverse button|' +
      '🔀 shuffle tracks button|🔁 repeat button|🔂 repeat single button|◀️ reverse button|🔼 upwards button|🔽 downwards button|➡️ right arrow|⬅️ left arrow|⬆️ up arrow|⬇️ down arrow|↗️ up-right arrow|↘️ down-right arrow|↙️ down-left arrow|' +
      '↖️ up-left arrow|↕️ up-down arrow|↔️ left-right arrow|🔄 counterclockwise arrows|↪️ left arrow curving right|↩️ right arrow curving left|🔃 clockwise arrows|➕ plus|➖ minus|➗ divide|✖️ multiply|♾️ infinity|💲 heavy dollar sign|' +
      '💱 currency exchange|™️ trade mark|©️ copyright|®️ registered|〰️ wavy dash|➰ curly loop|✔️ check mark|☑️ check box with check|🔘 radio button|🔴 red circle|🟠 orange circle|🟡 yellow circle|🟢 green circle|🔵 blue circle|' +
      '🟣 purple circle|⚫ black circle|⚪ white circle|🟤 brown circle|🔺 red triangle pointed up|🔻 red triangle pointed down|🔸 small orange diamond|🔹 small blue diamond|🔶 large orange diamond|🔷 large blue diamond|🔳 white square button|' +
      '🔲 black square button|▪️ black small square|▫️ white small square|◾ black medium-small square|◽ white medium-small square|◼️ black medium square|◻️ white medium square|🟥 red square|🟧 orange square|🟨 yellow square|🟩 green square|' +
      '🟦 blue square|🟪 purple square|⬛ black large square|⬜ white large square|🟫 brown square|🔈 speaker low volume|🔇 muted speaker|🔉 speaker medium volume|🔊 speaker high volume|🔔 bell|🔕 bell with slash|📣 megaphone|📢 loudspeaker',
  ],
  [
    'flags', 'Flags', '🏁',
    '🏁 chequered flag finish race|🚩 triangular flag|🎌 crossed flags|🏴 black flag|🏳️ white flag|🏳️‍🌈 rainbow flag pride|🏴‍☠️ pirate flag|🇺🇳 united nations|🇪🇺 european union|🇨🇳 china|🇺🇸 united states usa|🇬🇧 united kingdom uk britain|' +
      '🇯🇵 japan|🇰🇷 south korea|🇩🇪 germany|🇫🇷 france|🇮🇹 italy|🇪🇸 spain|🇵🇹 portugal|🇳🇱 netherlands|🇧🇪 belgium|🇨🇭 switzerland|🇦🇹 austria|🇸🇪 sweden|🇳🇴 norway|🇩🇰 denmark|🇫🇮 finland|🇮🇪 ireland|🇵🇱 poland|🇺🇦 ukraine|' +
      '🇷🇺 russia|🇹🇷 turkey|🇬🇷 greece|🇨🇦 canada|🇲🇽 mexico|🇧🇷 brazil|🇦🇷 argentina|🇨🇱 chile|🇨🇴 colombia|🇵🇪 peru|🇦🇺 australia|🇳🇿 new zealand|🇮🇳 india|🇮🇩 indonesia|🇹🇭 thailand|🇻🇳 vietnam|🇵🇭 philippines|🇲🇾 malaysia|' +
      '🇸🇬 singapore|🇭🇰 hong kong|🇲🇴 macao|🇹🇼 taiwan|🇸🇦 saudi arabia|🇦🇪 united arab emirates|🇮🇱 israel|🇪🇬 egypt|🇿🇦 south africa|🇳🇬 nigeria|🇰🇪 kenya',
  ],
];

export interface Emoji {
  char: string;
  name: string;
  /** it takes a skin tone */
  tone: boolean;
}
export interface EmojiCategory {
  id: string;
  name: string;
  icon: string;
  emoji: Emoji[];
}

export const emojiCategories: EmojiCategory[] = raw.map(([id, name, icon, list]) => ({
  id,
  name,
  icon,
  emoji: list.split('|').map((item) => {
    const tone = item.startsWith('*');
    const s = tone ? item.slice(1) : item;
    const space = s.indexOf(' ');
    return { char: s.slice(0, space), name: s.slice(space + 1), tone };
  }),
}));

/** the skin tones: none, light ... dark */
export const skinTones = ['', '\u{1F3FB}', '\u{1F3FC}', '\u{1F3FD}', '\u{1F3FE}', '\u{1F3FF}'];

/** an emoji in a skin tone (the tone after its first character, the variation selector taken away) */
export const withTone = (e: Emoji, tone: number) => {
  if (!e.tone || !tone) return e.char;
  const chars = [...e.char.replace(/️/g, '')];
  return chars[0] + skinTones[tone] + chars.slice(1).join('');
};
