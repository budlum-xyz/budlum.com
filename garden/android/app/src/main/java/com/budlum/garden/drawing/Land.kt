package com.budlum.garden.drawing

import kotlin.math.min

/*
 * The three layers of the brand page, grass on soil on stone, lying on one
 * another: src/own/land.ts of the page.
 */

/** How wide the paper of the drawings is, and where the front tip of a face lies on it. */
const val WIDE = 2036.0
private const val FRONT = 1214.0

/** How far below the grass the soil and the stone begin, and where the lowest of them ends. */
private const val SOIL = 84.0
private const val STONE = 196.0
const val DEEP = STONE + 1480

/** How much of each layer is there, 0 to 1: they come from above and settle. */
class Layers(val stone: Double = 1.0, val soil: Double = 1.0, val grass: Double = 1.0)

private class Layer(val name: String, val body: List<Way>, val mark: List<Way>, val paint: Ink, val lit: Ink, val low: Ink, val line: Ink, val edge: Ink?, val down: Double)

private val LAYERS by lazy {
    listOf(
        Layer("stone", rings(STONE_BODY), rings(STONE_MARK), Ink.STONE, Ink.STONE, Ink.STONE_LOW, Ink.SEAM, Ink.STONE_EDGE, STONE),
        Layer("soil", rings(SOIL_BODY), rings(SOIL_MARK), Ink.SOIL, Ink.SOIL_LIT, Ink.SOIL_LOW, Ink.FURROW, null, SOIL),
        Layer("grass", rings(GRASS_BODY), rings(GRASS_MARK), Ink.GRASS, Ink.GRASS_LIT, Ink.GRASS_LOW, Ink.TICK, null, 0.0),
    )
}
private val LID by lazy { rings(FACE) }

private fun List<Way>.down(by: Double) = map { way -> Way(way.points.map { P(it.x, it.y + by) }, way.open) }

fun land(layers: Layers = Layers()): List<Shape> = buildList {
    for ((one, there) in LAYERS.zip(listOf(layers.stone, layers.soil, layers.grass))) {
        if (there <= 0) continue
        val by = one.down - (1 - settle(there)) * 420
        val alpha = min(1.0, there * 2.4)
        val body = Fill(listOf(0.0 to one.paint, 0.35 to one.paint, 1.0 to one.low), P(WIDE / 2, by + 380), P(WIDE / 2, by + 1480))
        val face = Fill(listOf(0.0 to one.lit, 0.75 to one.paint, 1.0 to one.paint), P(WIDE * 0.38, by), P(WIDE * 0.58, by + FRONT))
        add(Shape(one.name, one.body.down(by), body, line = one.edge, wide = 4.0, alpha = alpha))
        add(Shape("${one.name} face", LID.down(by), face, alpha = alpha))
        add(Shape("${one.name} line", one.mark.down(by), Fill(one.line), holes = true, alpha = alpha))
    }
}
