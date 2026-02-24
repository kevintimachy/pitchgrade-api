"use strict";

function ownKeys(object, enumerableOnly) { var keys = Object.keys(object); if (Object.getOwnPropertySymbols) { var symbols = Object.getOwnPropertySymbols(object); if (enumerableOnly) symbols = symbols.filter(function (sym) { return Object.getOwnPropertyDescriptor(object, sym).enumerable; }); keys.push.apply(keys, symbols); } return keys; }

function _objectSpread(target) { for (var i = 1; i < arguments.length; i++) { var source = arguments[i] != null ? arguments[i] : {}; if (i % 2) { ownKeys(source, true).forEach(function (key) { _defineProperty(target, key, source[key]); }); } else if (Object.getOwnPropertyDescriptors) { Object.defineProperties(target, Object.getOwnPropertyDescriptors(source)); } else { ownKeys(source).forEach(function (key) { Object.defineProperty(target, key, Object.getOwnPropertyDescriptor(source, key)); }); } } return target; }

function _defineProperty(obj, key, value) { if (key in obj) { Object.defineProperty(obj, key, { value: value, enumerable: true, configurable: true, writable: true }); } else { obj[key] = value; } return obj; }

var mongoose = require("mongoose");

var Team = require("../models/Team");

var User = require("../models/User");

var resolveCoachId = function resolveCoachId(coachId) {
  var coach;
  return regeneratorRuntime.async(function resolveCoachId$(_context) {
    while (1) {
      switch (_context.prev = _context.next) {
        case 0:
          if (!(coachId === undefined)) {
            _context.next = 2;
            break;
          }

          return _context.abrupt("return", {
            coachId: undefined
          });

        case 2:
          if (!(coachId === null || coachId === "")) {
            _context.next = 4;
            break;
          }

          return _context.abrupt("return", {
            coachId: null
          });

        case 4:
          if (mongoose.Types.ObjectId.isValid(coachId)) {
            _context.next = 6;
            break;
          }

          return _context.abrupt("return", {
            error: {
              status: 400,
              message: "Invalid coachId"
            }
          });

        case 6:
          _context.next = 8;
          return regeneratorRuntime.awrap(User.findOne({
            _id: coachId,
            role: "coach"
          }).select("_id").lean());

        case 8:
          coach = _context.sent;

          if (coach) {
            _context.next = 11;
            break;
          }

          return _context.abrupt("return", {
            error: {
              status: 400,
              message: "coachId must belong to a coach user"
            }
          });

        case 11:
          return _context.abrupt("return", {
            coachId: coach._id
          });

        case 12:
        case "end":
          return _context.stop();
      }
    }
  });
};

exports.createTeam = function _callee(req, res, next) {
  var _req$body, name, ageGroup, competitionCategory, league, isActive, coachId, missing, _ref, resolvedCoachId, error, team;

  return regeneratorRuntime.async(function _callee$(_context2) {
    while (1) {
      switch (_context2.prev = _context2.next) {
        case 0:
          _context2.prev = 0;

          if (!(req.userRole !== "admin")) {
            _context2.next = 3;
            break;
          }

          return _context2.abrupt("return", res.status(403).json({
            message: "Only admins can create teams"
          }));

        case 3:
          _req$body = req.body, name = _req$body.name, ageGroup = _req$body.ageGroup, competitionCategory = _req$body.competitionCategory, league = _req$body.league, isActive = _req$body.isActive, coachId = _req$body.coachId;
          missing = [];
          if (!name) missing.push("name");
          if (!ageGroup) missing.push("ageGroup");
          if (!competitionCategory) missing.push("competitionCategory");
          if (!league) missing.push("league");

          if (!missing.length) {
            _context2.next = 11;
            break;
          }

          return _context2.abrupt("return", res.status(400).json({
            message: "Missing required fields",
            missing: missing
          }));

        case 11:
          _context2.next = 13;
          return regeneratorRuntime.awrap(resolveCoachId(coachId));

        case 13:
          _ref = _context2.sent;
          resolvedCoachId = _ref.coachId;
          error = _ref.error;

          if (!error) {
            _context2.next = 18;
            break;
          }

          return _context2.abrupt("return", res.status(error.status).json({
            message: error.message
          }));

        case 18:
          _context2.next = 20;
          return regeneratorRuntime.awrap(Team.create(_objectSpread({
            academyId: req.academyId,
            name: name,
            ageGroup: ageGroup,
            competitionCategory: competitionCategory,
            league: league,
            isActive: typeof isActive === "boolean" ? isActive : true,
            createdByUserId: req.userId
          }, resolvedCoachId !== undefined ? {
            coachId: resolvedCoachId
          } : {})));

        case 20:
          team = _context2.sent;
          return _context2.abrupt("return", res.status(201).json({
            message: "Team created",
            team: team
          }));

        case 24:
          _context2.prev = 24;
          _context2.t0 = _context2["catch"](0);

          if (!(_context2.t0 && _context2.t0.code === 11000)) {
            _context2.next = 28;
            break;
          }

          return _context2.abrupt("return", res.status(409).json({
            message: "A team with this name already exists in this academy"
          }));

        case 28:
          return _context2.abrupt("return", next(_context2.t0));

        case 29:
        case "end":
          return _context2.stop();
      }
    }
  }, null, null, [[0, 24]]);
};

exports.getTeams = function _callee2(req, res, next) {
  var filters, teams;
  return regeneratorRuntime.async(function _callee2$(_context3) {
    while (1) {
      switch (_context3.prev = _context3.next) {
        case 0:
          _context3.prev = 0;
          filters = {
            academyId: req.academyId,
            archivedAt: null
          };
          if (req.query.isActive === "true") filters.isActive = true;
          if (req.query.isActive === "false") filters.isActive = false;
          if (req.query.competitionCategory) filters.competitionCategory = req.query.competitionCategory;
          if (req.query.ageGroup) filters.ageGroup = req.query.ageGroup;
          _context3.next = 8;
          return regeneratorRuntime.awrap(Team.find(filters).sort({
            createdAt: -1
          }).lean());

        case 8:
          teams = _context3.sent;
          return _context3.abrupt("return", res.json({
            count: teams.length,
            teams: teams
          }));

        case 12:
          _context3.prev = 12;
          _context3.t0 = _context3["catch"](0);
          return _context3.abrupt("return", next(_context3.t0));

        case 15:
        case "end":
          return _context3.stop();
      }
    }
  }, null, null, [[0, 12]]);
};

exports.updateTeam = function _callee3(req, res, next) {
  var id, update, fields, _i, _fields, field, _ref2, resolvedCoachId, error, team;

  return regeneratorRuntime.async(function _callee3$(_context4) {
    while (1) {
      switch (_context4.prev = _context4.next) {
        case 0:
          _context4.prev = 0;

          if (!(req.userRole !== "admin")) {
            _context4.next = 3;
            break;
          }

          return _context4.abrupt("return", res.status(403).json({
            message: "Only admins can update teams"
          }));

        case 3:
          id = req.params.id;

          if (id) {
            _context4.next = 6;
            break;
          }

          return _context4.abrupt("return", res.status(400).json({
            message: "Team id is required"
          }));

        case 6:
          if (mongoose.Types.ObjectId.isValid(id)) {
            _context4.next = 8;
            break;
          }

          return _context4.abrupt("return", res.status(400).json({
            message: "Invalid team id"
          }));

        case 8:
          update = {};
          fields = ["name", "ageGroup", "competitionCategory", "league", "isActive", "archivedAt"];

          for (_i = 0, _fields = fields; _i < _fields.length; _i++) {
            field = _fields[_i];

            if (Object.prototype.hasOwnProperty.call(req.body, field)) {
              update[field] = req.body[field];
            }
          }

          if (!Object.prototype.hasOwnProperty.call(req.body, "coachId")) {
            _context4.next = 20;
            break;
          }

          _context4.next = 14;
          return regeneratorRuntime.awrap(resolveCoachId(req.body.coachId));

        case 14:
          _ref2 = _context4.sent;
          resolvedCoachId = _ref2.coachId;
          error = _ref2.error;

          if (!error) {
            _context4.next = 19;
            break;
          }

          return _context4.abrupt("return", res.status(error.status).json({
            message: error.message
          }));

        case 19:
          update.coachId = resolvedCoachId;

        case 20:
          if (!(Object.keys(update).length === 0)) {
            _context4.next = 22;
            break;
          }

          return _context4.abrupt("return", res.status(400).json({
            message: "No valid fields to update"
          }));

        case 22:
          _context4.next = 24;
          return regeneratorRuntime.awrap(Team.findOneAndUpdate({
            _id: id,
            academyId: req.academyId
          }, update, {
            returnDocument: "after",
            runValidators: true
          }).lean());

        case 24:
          team = _context4.sent;

          if (team) {
            _context4.next = 27;
            break;
          }

          return _context4.abrupt("return", res.status(404).json({
            message: "Team not found"
          }));

        case 27:
          return _context4.abrupt("return", res.json({
            message: "Team updated",
            team: team
          }));

        case 30:
          _context4.prev = 30;
          _context4.t0 = _context4["catch"](0);

          if (!(_context4.t0 && _context4.t0.code === 11000)) {
            _context4.next = 34;
            break;
          }

          return _context4.abrupt("return", res.status(409).json({
            message: "A team with this name already exists in this academy"
          }));

        case 34:
          return _context4.abrupt("return", next(_context4.t0));

        case 35:
        case "end":
          return _context4.stop();
      }
    }
  }, null, null, [[0, 30]]);
};

exports.deleteTeam = function _callee4(req, res, next) {
  var id, archived;
  return regeneratorRuntime.async(function _callee4$(_context5) {
    while (1) {
      switch (_context5.prev = _context5.next) {
        case 0:
          _context5.prev = 0;

          if (!(req.userRole !== "admin")) {
            _context5.next = 3;
            break;
          }

          return _context5.abrupt("return", res.status(403).json({
            message: "Only admins can delete teams"
          }));

        case 3:
          id = req.params.id;

          if (id) {
            _context5.next = 6;
            break;
          }

          return _context5.abrupt("return", res.status(400).json({
            message: "Team id is required"
          }));

        case 6:
          _context5.next = 8;
          return regeneratorRuntime.awrap(Team.findOneAndUpdate({
            _id: id,
            academyId: req.academyId,
            archivedAt: null
          }, {
            archivedAt: new Date(),
            isActive: false
          }, {
            "new": true
          }).lean());

        case 8:
          archived = _context5.sent;

          if (archived) {
            _context5.next = 11;
            break;
          }

          return _context5.abrupt("return", res.status(404).json({
            message: "Team not found or already archived"
          }));

        case 11:
          return _context5.abrupt("return", res.json({
            message: "Team archived",
            teamId: archived._id
          }));

        case 14:
          _context5.prev = 14;
          _context5.t0 = _context5["catch"](0);
          return _context5.abrupt("return", next(_context5.t0));

        case 17:
        case "end":
          return _context5.stop();
      }
    }
  }, null, null, [[0, 14]]);
};