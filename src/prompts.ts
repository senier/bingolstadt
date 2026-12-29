export const PROMPTS = `a cat
a dog on a leash
a horse
a cow
a sheep
a bird in flight
a goat
someone waving at the camera
someone on a phone
someone carrying an umbrella
someone in a wheelchair
someone asleep outdoors
a couple holding hands
a person in uniform
a person in a costume
a child on a scooter
a street musician
a group of tourists
someone eating
someone taking a photo
a red car
a yellow taxi
a police car
an ambulance
a fire engine
a tractor
a bus stop with people waiting
a double-decker bus
a tram
a train
a motorcycle with two riders
a tuk-tuk
a cargo bike
a camper van
a car with its boot open
a broken-down car
a boat on land
a boat on water
an aeroplane
a helicopter
a hot-air balloon
a crane
a digger
a cement mixer
a forklift
a wind turbine
solar panels
a satellite dish
a water tower
a lighthouse
a windmill
a castle
a church with two towers
a mosque
a temple
a graveyard
a fountain
a statue of a person
a statue of an animal
a war memorial
a clock on a building
a stopped escalator or outdoor stairs
a spiral staircase
a tunnel
a drawbridge
a suspension bridge
a railway crossing
a roundabout with something in it
a dead-end sign
a stop sign not in English
an animal warning sign
a speed limit above 100
a sign with a spelling mistake
a sign pointing to another country
a neon sign
a billboard with a face on it
a shop with a pun in its name
a barber shop
a bakery
a flower shop
a butcher
a bookshop
a pharmacy
a petrol station
a car wash
a drive-through
an ice-cream van or stand
a market stall
a vending machine
a phone box
a red letterbox
a public toilet
a playground slide
a swing
a trampoline
a swimming pool
a football pitch
a basketball hoop
a golf course
a tennis court
a skate park
a ferris wheel
a circus tent
a beach
a palm tree
a cactus
a sunflower
a tree growing through something
a pink house
a house with a blue door
a thatched roof
a treehouse
an abandoned building
a building under construction
a house number 42
a garden gnome
washing on a line
a mattress on the street
a sofa outdoors
a shopping trolley far from a shop
an overflowing bin
a scarecrow
a flagpole with three flags
a rainbow
snow
a waterfall
a volcano
a desert road
a river crossing
a rice field
a vineyard
a greenhouse
a barn
a haystack
a beehive
graffiti of a face
a mural of an animal
street art of a cartoon figure
a balloon
a wedding
a parade or demonstration
a queue of at least five people
a picnic
a skateboard
a person on a ladder
a street sweeper
a mirror showing the camera car
a glitch in the picture
a dinosaur
a giant piece of food
a robot
a pirate
a mannequin
a disco ball
a chessboard`.split('\n')

/** `count` distinct prompts, avoiding any in `not`. */
export const pickPrompts = (count: number, not: readonly string[] = [], random = Math.random) => {
  const pool = PROMPTS.filter(p => !not.includes(p))
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j]!, pool[i]!]
  }
  return pool.slice(0, count)
}
