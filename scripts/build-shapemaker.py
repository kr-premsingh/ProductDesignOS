"""Build and render Dooniq's Shapemaker in an isolated Blender background process."""

import argparse
import json
import math
import os
import sys
import time
from pathlib import Path

import bpy
from mathutils import Euler, Matrix, Vector

FPS = 24
LAST_FRAME = 192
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
        shader.inputs["Subsurface Weight"].default_value = 0.01
        shader.inputs["Subsurface Radius"].default_value = (0.12, 0.07, 0.06)
        shader.inputs["Sheen Weight"].default_value = 0.025
        geometry = nodes.new("ShaderNodeNewGeometry")
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 190
        noise.inputs["Detail"].default_value = 2.5
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.24
        bump.inputs["Distance"].default_value = 0.003
        variation = nodes.new("ShaderNodeMapRange")
        variation.inputs["To Min"].default_value = 0.86
        variation.inputs["To Max"].default_value = 1.04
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


def ring(surface: bpy.types.Material) -> bpy.types.Object:
    profile = [(0.64, -0.25), (0.92, -0.25)]
    for radius, depth, start in ((0.92, -0.12, -90), (0.92, 0.12, 0), (0.64, 0.15, 90), (0.64, -0.15, 180)):
        rounding = 0.13 if radius > 0.8 else 0.1
        for step in range(7):
            angle = math.radians(start + step * 15)
            profile.append((radius + rounding * math.cos(angle), depth + rounding * math.sin(angle)))
    profile = [point for index, point in enumerate(profile) if index == 0 or math.dist(point, profile[index - 1]) > 1e-6]
    if math.dist(profile[0], profile[-1]) < 1e-6:
        profile.pop()
    segments = 144
    vertices = []
    for segment in range(segments):
        angle = segment * math.tau / segments
        for radius, depth in profile:
            vertices.append((radius * math.sin(angle), depth, 1.52 + radius * math.cos(angle)))
    faces = []
    count = len(profile)
    for segment in range(segments):
        following = (segment + 1) % segments
        for index in range(count):
            after = (index + 1) % count
            faces.append((segment * count + index, following * count + index, following * count + after, segment * count + after))
    mesh = bpy.data.meshes.new("Rounded annular body mesh")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("Shapemaker / sculpted Q body", mesh)
    bpy.context.collection.objects.link(obj)
    return assign(obj, surface)


def soft_arm(name: str, surface: bpy.types.Material) -> bpy.types.Object:
    data = bpy.data.curves.new(name, "CURVE")
    data.dimensions = "3D"
    data.resolution_u = 18
    data.bevel_depth = 0.078
    data.bevel_resolution = 5
    data.use_fill_caps = True
    spline = data.splines.new("POLY")
    spline.points.add(13)
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    return assign(obj, surface)


def studio_floor() -> bpy.types.Material:
    result = bpy.data.materials.new("Studio / ivory contact-shadow backdrop")
    result.use_nodes = True
    nodes = result.node_tree.nodes
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    emission = nodes.new("ShaderNodeEmission")
    occlusion = nodes.new("ShaderNodeAmbientOcclusion")
    occlusion.inputs["Color"].default_value = linear_color("F6F3EC")
    occlusion.inputs["Distance"].default_value = 0.55
    result.node_tree.links.new(occlusion.outputs["Color"], emission.inputs["Color"])
    result.node_tree.links.new(emission.outputs[0], output.inputs["Surface"])
    return result


def transform_key(obj: bpy.types.Object, frame: int) -> None:
    obj.keyframe_insert("location", frame=frame)
    obj.keyframe_insert("rotation_quaternion", frame=frame)
    obj.keyframe_insert("scale", frame=frame)


def elbow(shoulder: Vector, hand: Vector, pole: Vector) -> Vector:
    delta = hand - shoulder
    length = 0.59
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
    scene.name = "Dooniq / Inspire Customize Own"
    scene["brand_promise"] = "Inspire. Customize. Own."
    scene["performance"] = "Inspect a blank tile, draw a sunrise and waves, present the finished design."
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 64
    scene.eevee.use_raytracing = True
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 6
    scene.render.resolution_x = 768
    scene.render.resolution_y = 768
    scene.render.resolution_percentage = 100
    scene.render.fps = FPS
    scene.frame_start = 1
    scene.frame_end = LAST_FRAME
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.use_file_extension = True
    scene.world = bpy.data.worlds.new("Soft studio ambience")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.7, 0.75, 1, 1)
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.12

    body = material("Indigo / fine matte elastomer", "523BDD", 0.68, textured=True)
    brow = material("Indigo / expressive brows", "30216F")
    eye = material("Eyes / polished midnight", "100E23", 0.09)
    eye.node_tree.nodes["Principled BSDF"].inputs["Coat Weight"].default_value = 0.45
    white = material("Eyes / warm ivory", "F7F3EC", 0.22)
    paper = material("Canvas / warm uncoated paper", "FFFDF7", 0.82)
    ink = material("Drawing / electric indigo", "5B4BFF", 0.48)
    apricot = material("Drawing / warm apricot", "FF985F", 0.55)
    handle = material("Stylus / midnight ink", "17152B", 0.32)
    floor = studio_floor()

    ring(body)
    tail = box("Shapemaker / softened Q tail", (0.44, 0.47, 1.02), body, 0.085)
    tail.location = (0.61, -0.3, 0.89)
    tail.rotation_euler[1] = math.radians(-43)
    for side, x in (("left", -0.43), ("right", 0.43)):
        sphere(f"{side} / ankle", (x, 0, 0.34), (0.095, 0.11, 0.25), body)
        shoe = sphere(f"{side} / grounded rounded foot", (x, -0.13, 0.068), (0.235, 0.32, 0.17), body)
        for vertex in shoe.data.vertices:
            vertex.co.z = max(-0.4, vertex.co.z)
        shoe.data.update()
        shoe.rotation_euler[2] = math.radians(8 if side == "left" else -8)

    eyes = []
    for side, x in (("left", -0.31), ("right", 0.28)):
        parent = empty(f"{side} / gaze and eyelid", (x, -0.248, 2.30))
        sphere(f"{side} / ivory eye rim", (0, -0.012, 0), (0.07, 0.017, 0.124), white, parent)
        pupil = sphere(f"{side} / glossy pupil", (0.003, -0.031, 0), (0.069, 0.028, 0.121), eye, parent)
        eyes.append((parent, pupil))
        slope = -1 if side == "left" else 1
        points = []
        for step in range(11):
            px = x - 0.1 + step * 0.02
            pz = 2.44 + slope * (step - 5) * 0.004 + 0.006 * math.sin(step * math.pi / 10)
            radius = math.hypot(px, pz - 1.52)
            surface_y = -0.25 if radius <= 0.92 else -0.12 - math.sqrt(0.13 ** 2 - (radius - 0.92) ** 2)
            points.append((px, surface_y - 0.01, pz))
        stroke(f"{side} / confident brow", points, brow, 0.019)

    arms = {}
    for side, sign in (("left", -1), ("right", 1)):
        arm = soft_arm(f"{side} / continuous soft arm", body)
        hand = empty(f"{side} / hand control")
        hand.rotation_mode = "QUATERNION"
        sphere(f"{side} / palm", (0, 0, 0), (0.105, 0.085, 0.112), body, hand)
        sphere(f"{side} / thumb", (-sign * 0.067, -0.02, -0.015), (0.046, 0.05, 0.067), body, hand)
        for finger in range(3):
            sphere(f"{side} / finger {finger + 1}", (-0.04 + finger * 0.036, -0.064, 0.015), (0.025, 0.034, 0.066), body, hand)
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
    pen_axis = Vector((0.24, -0.18, 0.35)).normalized()
    rest_tip = Vector((0.96, -0.4, 0.81))
    previous_tip = rest_tip.copy()
    max_contact_error = 0.0
    for frame in range(1, LAST_FRAME + 1):
        lift = ease((frame - 1) / 34)
        present = ease((frame - 142) / 24)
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
                tip = previous_tip.lerp(rest_tip, 0.18)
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
            shoulder = Vector((sign * 0.82, -0.12, 1.48))
            target = targets[side]
            working = ease((frame - 25) / 18) * (1 - ease((frame - 142) / 18))
            pole = Vector((sign * 1.03, -0.4 - (0.35 * working if side == "right" else 0), 0.95 + (0.48 * working if side == "right" else 0)))
            bend = elbow(shoulder, target, pole)
            pose_arm(arm, shoulder, bend, target, frame)
            hand.location = target
            hand.rotation_quaternion = rotation if side == "left" else pen_axis.to_track_quat("Z", "Y")
            transform_key(hand, frame)

        for parent, pupil in eyes:
            closed = min(abs(frame - 34), abs(frame - 169))
            parent.scale.z = 0.08 + 0.92 * min(1.0, closed / 3)
            parent.keyframe_insert("scale", frame=frame)
            pupil.location.x = 0.006 + 0.020 * min(1.0, max(-1.0, tip.x)) * (1 - present)
            pupil.location.z = -0.026 * lift * (1 - present)
            pupil.keyframe_insert("location", frame=frame)

    if max_contact_error > 0.001:
        raise ValueError(f"The stylus leaves the drawing surface: {max_contact_error:.6f}m.")
    for prop in (tile, stylus):
        prop.scale = (0, 0, 0)
        prop.keyframe_insert("scale", frame=0)
    for side, sign in (("left", -1), ("right", 1)):
        arm, hand = arms[side]
        pose_arm(arm, Vector((sign * 0.82, -0.12, 1.48)), Vector((sign * 0.82, 0.52, 1.24)), Vector((sign * 0.7, 0.28, 1.0)), 0)
        hand.location = (sign * 0.7, 0.28, 1.0)
        hand.keyframe_insert("location", frame=0)
    for parent, pupil in eyes:
        parent.scale.z = 1
        parent.keyframe_insert("scale", frame=0)
        pupil.location = (0.003, -0.031, 0)
        pupil.keyframe_insert("location", frame=0)
    scene["maximum_stylus_contact_error_m"] = max_contact_error
    for name, frame in (("PORTRAIT / neutral brand pose", 0), ("INSPIRE / inspect a blank tile", 1), ("CUSTOMIZE / draw the artwork", 44), ("OWN / present the result", 145)):
        scene.timeline_markers.new(name, frame=frame)

    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -0.002))
    ground = bpy.context.object
    ground.name = "Studio / seamless ground and contact shadows"
    assign(ground, floor)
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
    scene.render.filepath = "//shapemaker-create.mp4"
    blend_path = (options.output if options.mode == "render" else options.work_dir) / "shapemaker.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path), compress=True)
    if options.mode == "preview":
        for frame in (0, 1, 96, 180):
            status("preview", frame=frame)
            scene.frame_set(frame)
            scene.render.filepath = str(options.work_dir / f"shapemaker-look-{frame}.png")
            bpy.ops.render.render(write_still=True)

    if options.mode == "render":
        scene.frame_set(0)
        scene.render.filepath = str(options.output / "shapemaker.png")
        bpy.ops.render.render(write_still=True)
        scene.frame_set(1)
        scene.render.filepath = str(options.output / "shapemaker-create-poster.png")
        bpy.ops.render.render(write_still=True)
        scene.render.image_settings.media_type = "VIDEO"
        scene.render.image_settings.file_format = "FFMPEG"
        scene.render.ffmpeg.format = "MPEG4"
        scene.render.ffmpeg.codec = "H264"
        scene.render.ffmpeg.constant_rate_factor = "HIGH"
        scene.render.filepath = str(options.output / "shapemaker-create.mp4")

        def progress(render_scene, *_args) -> None:
            status("rendering", frame=render_scene.frame_current, frames=LAST_FRAME)

        bpy.app.handlers.render_post.append(progress)
        status("rendering", frame=1, frames=LAST_FRAME)
        bpy.ops.render.render(animation=True)
        bpy.app.handlers.render_post.remove(progress)
        scene.frame_set(1)
        scene.render.filepath = "//shapemaker-create.mp4"
        bpy.ops.wm.save_as_mainfile(filepath=str(blend_path), compress=True)
    status("complete", mode=options.mode, fps=FPS, frames=LAST_FRAME, contact_error_m=scene["maximum_stylus_contact_error_m"])


if __name__ == "__main__":
    main()
