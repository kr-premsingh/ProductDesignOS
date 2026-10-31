"""Build and render Qubi, Dooniq's creative companion, in an isolated Blender background process."""

import argparse
import json
import math
import os
import random
import sys
import time
from pathlib import Path

import bpy
from mathutils import Euler, Matrix, Vector

FPS = 24
LAST_FRAME = 192
BODY_CENTER = 1.42
BODY_RADIUS = 0.80
BODY_THICKNESS = 0.34
BODY_DEPTH = 0.34
ROOT = Path(__file__).resolve().parents[1]


def arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=("preview", "render"), default="preview")
    parser.add_argument("--output", type=Path, default=ROOT / "apps" / "web" / "public" / "brand")
    parser.add_argument("--work-dir", type=Path, required=True)
    return parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])


def linear_color(hex_color: str) -> tuple[float, float, float, float]:
    values = [int(hex_color[index:index + 2], 16) / 255 for index in (0, 2, 4)]
    red, green, blue = (value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4 for value in values)
    return red, green, blue, 1.0


def material(name: str, color: str, roughness: float = 0.55, textured: bool = False) -> bpy.types.Material:
    result = bpy.data.materials.new(name)
    result.use_nodes = True
    if result.node_tree is None:
        raise RuntimeError(f"Blender did not create a node tree for {name}.")
    nodes = result.node_tree.nodes
    shader = next(node for node in nodes if node.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = linear_color(color)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Specular IOR Level"].default_value = 0.24
    if textured:
        shader.inputs["Subsurface Weight"].default_value = 0.025
        shader.inputs["Subsurface Radius"].default_value = (0.12, 0.07, 0.06)
        shader.inputs["Sheen Weight"].default_value = 0.22
        shader.inputs["Sheen Roughness"].default_value = 0.72
        geometry = nodes.new("ShaderNodeNewGeometry")
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 240
        noise.inputs["Detail"].default_value = 2.5
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.11
        bump.inputs["Distance"].default_value = 0.0012
        variation = nodes.new("ShaderNodeMapRange")
        variation.inputs["To Min"].default_value = 0.96
        variation.inputs["To Max"].default_value = 1.02
        pigment = nodes.new("ShaderNodeMixRGB")
        pigment.blend_type = "MULTIPLY"
        pigment.inputs[0].default_value = 1
        pigment.inputs[1].default_value = linear_color(color)
        result.node_tree.links.new(geometry.outputs["Position"], noise.inputs["Vector"])
        result.node_tree.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        result.node_tree.links.new(bump.outputs["Normal"], shader.inputs["Normal"])
        result.node_tree.links.new(noise.outputs["Fac"], variation.inputs["Value"])
        result.node_tree.links.new(variation.outputs["Result"], pigment.inputs[2])
        result.node_tree.links.new(pigment.outputs[0], shader.inputs["Base Color"])
    return result


def assign(obj: bpy.types.Object, surface: bpy.types.Material) -> bpy.types.Object:
    obj.data.materials.append(surface)
    if obj.type == "MESH":
        for polygon in obj.data.polygons:
            polygon.use_smooth = True
    return obj


def empty(name: str, location=(0.0, 0.0, 0.0)) -> bpy.types.Object:
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    obj.empty_display_size = 0.08
    return obj


def sphere(name: str, location, scale, surface: bpy.types.Material, parent=None) -> bpy.types.Object:
    bpy.ops.mesh.primitive_uv_sphere_add(segments=40, ring_count=24, radius=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    if parent is not None:
        obj.parent = parent
    return assign(obj, surface)


def box(name: str, dimensions, surface: bpy.types.Material, bevel: float = 0.06, parent=None) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cube_add(size=1)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    modifier = obj.modifiers.new("Soft sculpted edges", "BEVEL")
    modifier.width = bevel
    modifier.segments = 6
    modifier = obj.modifiers.new("Weighted surface normals", "WEIGHTED_NORMAL")
    modifier.keep_sharp = True
    if parent is not None:
        obj.parent = parent
    return assign(obj, surface)


def stroke(name: str, points, surface: bpy.types.Material, radius: float, parent=None) -> bpy.types.Object:
    data = bpy.data.curves.new(name, "CURVE")
    data.dimensions = "3D"
    data.bevel_depth = radius
    data.bevel_resolution = 4
    data.use_fill_caps = True
    data.bevel_factor_mapping_end = "SPLINE"
    spline = data.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for point, coordinate in zip(spline.points, points):
        point.co = (*coordinate, 1)
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return assign(obj, surface)


def signed_power(value: float, power: float) -> float:
    return math.copysign(abs(value) ** power, value)


def body_point(angle: float, profile: float) -> Vector:
    radius = BODY_RADIUS + BODY_THICKNESS * signed_power(math.cos(profile), 0.72)
    return Vector((
        radius * math.sin(angle),
        BODY_DEPTH * signed_power(math.sin(profile), 0.82),
        BODY_CENTER + radius * math.cos(angle),
    ))


def front_depth(x: float, z: float) -> float:
    position = (math.hypot(x, z - BODY_CENTER) - BODY_RADIUS) / BODY_THICKNESS
    cosine = signed_power(min(1.0, max(-1.0, position)), 1 / 0.72)
    return -BODY_DEPTH * math.sqrt(max(0, 1 - cosine * cosine)) ** 0.82


def ring(surface: bpy.types.Material) -> bpy.types.Object:
    segments = 144
    count = 48
    vertices = [body_point(segment * math.tau / segments, profile * math.tau / count)
                for segment in range(segments) for profile in range(count)]
    faces = []
    for segment in range(segments):
        following = (segment + 1) % segments
        for index in range(count):
            after = (index + 1) % count
            faces.append((segment * count + index, following * count + index, following * count + after, segment * count + after))
    mesh = bpy.data.meshes.new("Rounded annular body mesh")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("Qubi / sculpted Q body", mesh)
    bpy.context.collection.objects.link(obj)
    return assign(obj, surface)


def velvet(surface: bpy.types.Material) -> bpy.types.Object:
    generator = random.Random(7051)
    data = bpy.data.curves.new("Velvet / individually tapered microfibers", "CURVE")
    data.dimensions = "3D"
    data.bevel_depth = 0.0009
    data.bevel_resolution = 0
    data.use_fill_caps = True
    for _ in range(22_000):
        angle, profile = generator.random() * math.tau, generator.random() * math.tau
        base = body_point(angle, profile)
        if base.y < -0.18 and base.z > 1.91 and abs(base.x) < 0.59:
            continue
        tangent = (body_point(angle + 0.001, profile) - body_point(angle - 0.001, profile)).normalized()
        across = (body_point(angle, profile + 0.001) - body_point(angle, profile - 0.001)).normalized()
        normal = tangent.cross(across).normalized()
        length = generator.uniform(0.007, 0.013)
        lean = tangent * generator.uniform(-0.3, 0.3) + across * 0.18
        spline = data.splines.new("POLY")
        spline.points.add(2)
        for point, position, radius in zip(spline.points, (
            base - normal * 0.001,
            base + (normal + lean * 0.45) * length * 0.6,
            base + (normal + lean) * length,
        ), (0.8, 0.55, 0.06)):
            point.co = (*position, 1)
            point.radius = radius
    obj = bpy.data.objects.new("Qubi / short velvet coat", data)
    bpy.context.collection.objects.link(obj)
    return assign(obj, surface)


def soft_arm(name: str, surface: bpy.types.Material) -> bpy.types.Object:
    data = bpy.data.curves.new(name, "CURVE")
    data.dimensions = "3D"
    data.resolution_u = 18
    data.bevel_depth = 0.105
    data.bevel_resolution = 5
    data.use_fill_caps = True
    spline = data.splines.new("POLY")
    spline.points.add(13)
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    return assign(obj, surface)


def transform_key(obj: bpy.types.Object, frame: int) -> None:
    obj.keyframe_insert("location", frame=frame)
    obj.keyframe_insert("rotation_quaternion", frame=frame)
    obj.keyframe_insert("scale", frame=frame)


def elbow(shoulder: Vector, hand: Vector, pole: Vector) -> Vector:
    delta = hand - shoulder
    length = 0.62
    if delta.length >= 2 * length:
        raise ValueError(f"Unreachable hand pose: {delta.length:.3f}m exceeds the arm's reach.")
    direction = delta.normalized()
    middle = (hand + shoulder) / 2
    bend = pole - middle
    bend -= direction * bend.dot(direction)
    return middle + bend.normalized() * math.sqrt(length * length - delta.length_squared / 4)


def pose_arm(arm: bpy.types.Object, shoulder: Vector, joint: Vector, hand: Vector, frame: int) -> None:
    start = joint + (shoulder - joint).normalized() * 0.14
    end = joint + (hand - joint).normalized() * 0.14
    coordinates = [shoulder, start]
    for step in range(1, 12):
        amount = step / 11
        coordinates.append((1 - amount) ** 2 * start + 2 * (1 - amount) * amount * joint + amount ** 2 * end)
    coordinates.append(hand)
    for point, coordinate in zip(arm.data.splines[0].points, coordinates):
        point.co = (*coordinate, 1)
        point.keyframe_insert("co", frame=frame)


def ease(value: float) -> float:
    value = min(1.0, max(0.0, value))
    return value * value * (3 - 2 * value)


def cubic(points, amount: float) -> Vector:
    a, b, c, d = (Vector(point) for point in points)
    return (1 - amount) ** 3 * a + 3 * (1 - amount) ** 2 * amount * b + 3 * (1 - amount) * amount ** 2 * c + amount ** 3 * d


def drawing_tip(points: list[Vector], progress: float) -> Vector:
    lengths = [(end - start).length for start, end in zip(points, points[1:])]
    remaining = sum(lengths) * progress
    for index, length in enumerate(lengths):
        if remaining <= length:
            return points[index].lerp(points[index + 1], remaining / length)
        remaining -= length
    return points[-1].copy()


def area(name: str, location, energy: float, size: float, color) -> None:
    data = bpy.data.lights.new(name, "AREA")
    data.energy = energy
    data.shape = "DISK"
    data.size = size
    data.color = color
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (Vector((0, 0, 1.3)) - obj.location).to_track_quat("-Z", "Y").to_euler()


def build_scene() -> bpy.types.Scene:
    if not bpy.app.background:
        raise RuntimeError("Run this builder with --background --factory-startup, not inside an open Blender project.")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "Dooniq / Qubi / Inspire Customize Own"
    scene["mascot_name"] = "Qubi"
    scene["brand_promise"] = "Inspire. Customize. Own."
    scene["performance"] = "Inspect, draw, smile at the result, then present the design with a delighted ta-da."
    scene["surface"] = "Short velvet microfibers with a clean expressive face."
    scene["background"] = "True transparent alpha. No floor, backdrop, or color key."
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 48
    scene.eevee.use_raytracing = False
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 6
    scene.render.resolution_x = 768
    scene.render.resolution_y = 768
    scene.render.resolution_percentage = 100
    scene.render.fps = FPS
    scene.frame_start = 1
    scene.frame_end = LAST_FRAME
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.use_file_extension = True
    scene.world = bpy.data.worlds.new("Soft studio ambience")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.7, 0.75, 1, 1)
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.12

    body = material("Indigo / soft velvet skin", "6250EA", 0.63, textured=True)
    fibers = material("Indigo / velvet tips", "7160F0", 0.78)
    fibers.node_tree.nodes["Principled BSDF"].inputs["Sheen Weight"].default_value = 0.35
    brow = material("Indigo / gentle brows and smile", "403188", 0.72)
    eye = material("Eyes / polished midnight", "100E23", 0.09)
    eye.node_tree.nodes["Principled BSDF"].inputs["Coat Weight"].default_value = 0.45
    white = material("Eyes / warm ivory", "F4F0E7", 0.23)
    iris = material("Eyes / warm hazel iris", "A76E30", 0.28)
    iris_nodes = iris.node_tree.nodes
    iris_noise = iris_nodes.new("ShaderNodeTexNoise")
    iris_noise.inputs["Scale"].default_value = 52
    iris_noise.inputs["Detail"].default_value = 3
    iris_ramp = iris_nodes.new("ShaderNodeValToRGB")
    iris_ramp.color_ramp.elements[0].color = linear_color("56351D")
    iris_ramp.color_ramp.elements[1].color = linear_color("D4A55C")
    iris.node_tree.links.new(iris_noise.outputs["Fac"], iris_ramp.inputs["Fac"])
    iris.node_tree.links.new(iris_ramp.outputs["Color"], iris_nodes["Principled BSDF"].inputs["Base Color"])
    paper = material("Canvas / warm uncoated paper", "FFFDF7", 0.82)
    ink = material("Drawing / electric indigo", "5B4BFF", 0.48)
    apricot = material("Drawing / warm apricot", "FF985F", 0.55)
    handle = material("Stylus / midnight ink", "17152B", 0.32)

    ring(body)
    coat = velvet(fibers)
    scene["velvet_strands"] = len(coat.data.splines)
    tail = box("Qubi / integrated Q tail", (0.50, 0.50, 0.84), body, 0.12)
    tail.location = (0.68, -0.17, 0.74)
    tail.rotation_euler[1] = math.radians(-48)
    for side, x in (("left", -0.43), ("right", 0.43)):
        sphere(f"{side} / sturdy ankle", (x, 0, 0.27), (0.14, 0.15, 0.19), body)
        shoe = sphere(f"{side} / grounded rounded foot", (x, -0.15, 0.084), (0.275, 0.35, 0.21), body)
        for vertex in shoe.data.vertices:
            vertex.co.z = max(-0.4, vertex.co.z)
        shoe.data.update()
        shoe.rotation_euler[2] = math.radians(8 if side == "left" else -8)

    eyes = []
    brows = []
    for side, x in (("left", -0.31), ("right", 0.28)):
        parent = empty(f"{side} / gaze and eyelid", (x, front_depth(x, 2.22) - 0.012, 2.22))
        sphere(f"{side} / soft eye socket", (0, 0.012, 0), (0.15, 0.055, 0.183), body, parent)
        sphere(f"{side} / ivory sclera", (0, -0.022, 0), (0.13, 0.052, 0.16), white, parent)
        gaze = empty(f"{side} / iris gaze")
        gaze.parent = parent
        sphere(f"{side} / iris limbal ring", (0, -0.070, 0), (0.092, 0.017, 0.109), brow, gaze)
        sphere(f"{side} / natural hazel iris", (0, -0.084, 0), (0.080, 0.02, 0.096), iris, gaze)
        sphere(f"{side} / glossy pupil", (0, -0.102, 0), (0.048, 0.019, 0.062), eye, gaze)
        sphere(f"{side} / soft catchlight", (-0.019, -0.119, 0.028), (0.014, 0.008, 0.019), white, gaze)
        eyes.append((parent, gaze))
        points = []
        for step in range(13):
            px = x - 0.12 + step * 0.02
            pz = 2.425 + 0.028 * math.sin(step * math.pi / 12)
            points.append((px, front_depth(px, pz) - 0.014, pz))
        brows.append(stroke(f"{side} / curious raised brow", points, brow, 0.014))
    smile_points = []
    for step in range(19):
        x = -0.15 + step / 18 * 0.3
        z = 2.025 + 0.037 * (x / 0.15) ** 2
        smile_points.append((x, front_depth(x, z) - 0.014, z))
    smile = stroke("Face / friendly smile", smile_points, brow, 0.012)

    arms = {}
    for side, sign in (("left", -1), ("right", 1)):
        arm = soft_arm(f"{side} / continuous soft arm", body)
        hand = empty(f"{side} / hand control")
        hand.rotation_mode = "QUATERNION"
        sphere(f"{side} / palm", (0, 0, 0), (0.122, 0.10, 0.127), body, hand)
        sphere(f"{side} / thumb", (-sign * 0.078, -0.025, -0.015), (0.054, 0.058, 0.075), body, hand)
        for finger in range(3):
            sphere(f"{side} / finger {finger + 1}", (-0.047 + finger * 0.043, -0.075, 0.015), (0.032, 0.04, 0.073), body, hand)
        arms[side] = (arm, hand)

    tile = empty("Canvas / presentation control")
    tile.rotation_mode = "QUATERNION"
    box("Canvas / rounded paper tile", (0.86, 0.065, 0.95), paper, 0.045, tile)
    sun = [Vector((-0.15 + 0.112 * math.cos(t * math.tau / 80), -0.046, 0.19 + 0.112 * math.sin(t * math.tau / 80))) for t in range(81)]
    wave = [cubic(((-0.31, -0.048, -0.045), (-0.09, -0.048, 0.27), (0.04, -0.048, -0.34), (0.31, -0.048, -0.07)), step / 90) for step in range(91)]
    second_wave = [cubic(((-0.3, -0.048, -0.24), (-0.13, -0.048, -0.03), (0.10, -0.048, -0.39), (0.3, -0.048, -0.22)), step / 70) for step in range(71)]
    drawing = []
    for name, points, color, start, end, radius in (
        ("Sun", sun, apricot, 44, 74, 0.028),
        ("Indigo wave", wave, ink, 81, 116, 0.036),
        ("Apricot wave", second_wave, apricot, 121, 140, 0.029),
    ):
        obj = stroke(f"Artwork / {name}", points, color, radius, tile)
        drawing.append((obj, points, start, end))
        obj.hide_render = True
        obj.keyframe_insert("hide_render", frame=1)
        obj.keyframe_insert("hide_render", frame=start - 1)
        obj.hide_render = False
        obj.keyframe_insert("hide_render", frame=start)
        obj.data.bevel_factor_end = 0
        obj.data.keyframe_insert("bevel_factor_end", frame=start)
        obj.data.bevel_factor_end = 1
        obj.data.keyframe_insert("bevel_factor_end", frame=end)

    stylus = empty("Stylus / tip control")
    stylus.rotation_mode = "QUATERNION"
    shaft = box("Stylus / ink barrel", (0.043, 0.043, 0.32), handle, 0.016, stylus)
    shaft.location.z = 0.20
    sphere("Stylus / rounded drawing nib", (0, 0, 0.027), (0.019, 0.019, 0.03), apricot, stylus)
    sphere("Stylus / apricot end cap", (0, 0, 0.372), (0.024, 0.024, 0.028), apricot, stylus)

    camera_location = Vector((4.3, -11.8, 4.5))
    drawing_axis = Vector((0.24, -0.18, 0.35)).normalized()
    rest_tip = Vector((0.96, -0.4, 0.81))
    previous_tip = rest_tip.copy()
    max_contact_error = 0.0
    for frame in range(1, LAST_FRAME + 1):
        lift = ease((frame - 1) / 34)
        present = ease((frame - 142) / 24)
        celebrate = ease((frame - 150) / 20)
        pen_axis = drawing_axis.lerp(Vector((0.10, -0.05, 0.40)).normalized(), celebrate).normalized()
        position = Vector((-0.56, -0.5, 0.85)).lerp(Vector((0.18, -0.64, 1.36)), lift)
        position = position.lerp(Vector((0.10, -0.91, 1.44)), present)
        rotation = Euler((math.radians(-8), math.radians(-12), math.radians(-23))).to_quaternion().slerp(
            Euler((math.radians(5), math.radians(-4), math.radians(-10))).to_quaternion(), lift
        )
        rotation = rotation.slerp((camera_location - position).to_track_quat("-Y", "Z"), present)
        tile.location = position
        tile.rotation_quaternion = rotation
        transform_key(tile, frame)
        matrix = Matrix.Translation(position) @ rotation.to_matrix().to_4x4()

        active = next((entry for entry in drawing if entry[2] <= frame <= entry[3]), None)
        if active is not None:
            obj, points, start, end = active
            progress = ease((frame - start) / (end - start))
            local_point = drawing_tip(points, progress)
            tip = matrix @ local_point
            obj.data.bevel_factor_end = progress
            obj.data.keyframe_insert("bevel_factor_end", frame=frame)
            max_contact_error = max(max_contact_error, (matrix.inverted() @ tip - local_point).length)
        else:
            following = next((entry for entry in drawing if entry[2] > frame), None)
            if following is not None and frame >= 30:
                target = matrix @ following[1][0]
                tip = previous_tip.lerp(target + Vector((0, -0.065, 0.055)), 0.24)
            else:
                wave = math.sin(math.tau * min(1.0, max(0.0, (frame - 170) / 16))) * 0.06
                delighted_tip = Vector((1.04 + wave, -0.43, 1.53))
                tip = previous_tip.lerp(rest_tip.lerp(delighted_tip, celebrate), 0.24)
        previous_tip = tip.copy()
        stylus.location = tip
        stylus.rotation_quaternion = pen_axis.to_track_quat("Z", "Y")
        transform_key(stylus, frame)

        targets = {
            "left": matrix @ Vector((-0.43, -0.006, -0.055)),
            "right": tip + pen_axis * 0.245,
        }
        for side, sign in (("left", -1), ("right", 1)):
            arm, hand = arms[side]
            shoulder = Vector((sign * 0.91, -0.13, 1.42))
            target = targets[side]
            working = ease((frame - 25) / 18) * (1 - ease((frame - 142) / 18))
            pole = Vector((sign * 1.03, -0.4 - (0.35 * working if side == "right" else 0), 0.95 + (0.48 * working if side == "right" else 0)))
            bend = elbow(shoulder, target, pole)
            pose_arm(arm, shoulder, bend, target, frame)
            hand.location = target
            hand.rotation_quaternion = rotation if side == "left" else pen_axis.to_track_quat("Z", "Y")
            transform_key(hand, frame)

        for parent, gaze in eyes:
            closed = min(abs(frame - 34), abs(frame - 169))
            parent.scale.z = 0.08 + 0.92 * min(1.0, closed / 3)
            parent.keyframe_insert("scale", frame=frame)
            gaze.location.x = 0.014 + 0.020 * min(1.0, max(-1.0, tip.x)) * (1 - present)
            gaze.location.z = -0.030 * lift * (1 - present)
            gaze.keyframe_insert("location", frame=frame)
        for brow_object in brows:
            brow_object.location.z = 0.014 * present
            brow_object.keyframe_insert("location", frame=frame)
        for index, point in enumerate(smile.data.splines[0].points):
            x = (-0.15 + index / 18 * 0.3) * (1 + 0.18 * present)
            z = 2.025 + (0.037 + 0.018 * present) * (x / (0.15 * (1 + 0.18 * present))) ** 2
            point.co = (x, front_depth(x, z) - 0.014, z, 1)
            point.keyframe_insert("co", frame=frame)

    if max_contact_error > 0.001:
        raise ValueError(f"The stylus leaves the drawing surface: {max_contact_error:.6f}m.")
    for prop in (tile, stylus):
        prop.scale = (0, 0, 0)
        prop.keyframe_insert("scale", frame=0)
    for side, sign in (("left", -1), ("right", 1)):
        arm, hand = arms[side]
        pose_arm(arm, Vector((sign * 0.91, -0.13, 1.42)), Vector((sign * 1.17, -0.18, 1.08)), Vector((sign * 1.06, -0.30, 0.88)), 0)
        hand.location = (sign * 1.06, -0.30, 0.88)
        hand.keyframe_insert("location", frame=0)
    for parent, gaze in eyes:
        parent.scale.z = 1
        parent.keyframe_insert("scale", frame=0)
        gaze.location = (0.014, 0, 0)
        gaze.keyframe_insert("location", frame=0)
    scene["maximum_stylus_contact_error_m"] = max_contact_error
    for name, frame in (("PORTRAIT / friendly brand pose", 0), ("INSPIRE / inspect a blank tile", 1), ("CUSTOMIZE / draw the artwork", 44), ("OWN / delighted reveal", 145)):
        scene.timeline_markers.new(name, frame=frame)

    area("Studio / large warm key", (-3.5, -4.5, 6), 500, 4, (1.0, 0.97, 0.94))
    area("Studio / cool fill", (4, -3, 4), 160, 5, (0.94, 0.95, 1.0))
    area("Studio / soft rim", (2, 3, 4.5), 280, 3, (0.92, 0.94, 1.0))
    camera_data = bpy.data.cameras.new("Portrait product camera")
    camera = bpy.data.objects.new("Studio / camera", camera_data)
    bpy.context.collection.objects.link(camera)
    camera.location = camera_location
    camera.rotation_euler = (Vector((0.08, -0.05, 1.32)) - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera_data.type = "ORTHO"
    camera_data.ortho_scale = 3.55
    scene.camera = camera
    scene.frame_set(1)
    return scene


def main() -> None:
    options = arguments()
    options.work_dir.mkdir(parents=True, exist_ok=True)
    options.output.mkdir(parents=True, exist_ok=True)
    log = (options.work_dir / "render.log").open("w", encoding="utf-8", buffering=1)
    sys.stderr = log
    started = time.perf_counter()

    def status(phase: str, **details) -> None:
        path = options.work_dir / "status.json"
        temporary = path.with_suffix(".tmp")
        temporary.write_text(json.dumps({
            "phase": phase, "pid": os.getpid(), "seconds": round(time.perf_counter() - started, 2), **details
        }, indent=2), encoding="utf-8")
        temporary.replace(path)

    status("building")
    scene = build_scene()
    bpy.context.preferences.filepaths.save_version = 0
    scene.render.filepath = "//shapemaker-create.webm"
    blend_path = options.work_dir / "shapemaker.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path), compress=True)
    if options.mode == "preview":
        for frame in (0, 1, 96, 180):
            status("preview", frame=frame)
            scene.frame_set(frame)
            scene.render.filepath = str(options.work_dir / f"shapemaker-look-{frame}.png")
            bpy.ops.render.render(write_still=True)

    if options.mode == "render":
        scene.frame_set(0)
        scene.render.filepath = str(options.work_dir / "shapemaker.png")
        bpy.ops.render.render(write_still=True)
        scene.frame_set(1)
        scene.render.filepath = str(options.work_dir / "shapemaker-create-poster.png")
        bpy.ops.render.render(write_still=True)
        scene.render.image_settings.media_type = "VIDEO"
        scene.render.image_settings.file_format = "FFMPEG"
        scene.render.ffmpeg.format = "WEBM"
        scene.render.ffmpeg.codec = "WEBM"
        scene.render.image_settings.color_mode = "RGBA"
        scene.render.ffmpeg.constant_rate_factor = "HIGH"
        scene.render.filepath = str(options.work_dir / "shapemaker-create.webm")

        def progress(render_scene, *_args) -> None:
            status("rendering", frame=render_scene.frame_current, frames=LAST_FRAME)

        bpy.app.handlers.render_post.append(progress)
        status("rendering", frame=1, frames=LAST_FRAME)
        bpy.ops.render.render(animation=True)
        bpy.app.handlers.render_post.remove(progress)
        scene.frame_set(1)
        scene.render.filepath = "//shapemaker-create.webm"
        bpy.ops.wm.save_as_mainfile(filepath=str(blend_path), compress=True)
        for name in ("shapemaker.png", "shapemaker-create-poster.png", "shapemaker-create.webm", "shapemaker.blend"):
            (options.work_dir / name).replace(options.output / name)
    status("complete", mode=options.mode, fps=FPS, frames=LAST_FRAME, contact_error_m=scene["maximum_stylus_contact_error_m"])


if __name__ == "__main__":
    main()
